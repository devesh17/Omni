"""scrcpy-server runner + H.264 NAL stream reader.

Flow:
1. Push `scrcpy-server.jar` to the device once per session.
2. `adb reverse localabstract:scrcpy tcp:<port>` so the device-side server connects
   back to our local listener.
3. Start the server with `app_process` and a fixed feature flagset.
4. Accept one socket: 64-byte device meta, then a stream of `(pts:u64, size:u32)` headers
   followed by `size` bytes of H.264. We expose those as an async iterator of bytes.

The bridge to aiortc lives in `webrtc.py`; this module just produces raw H.264 frames.
"""

from __future__ import annotations

import asyncio
import logging
import secrets
import socket
import struct
from contextlib import suppress
from dataclasses import dataclass
from pathlib import Path
from typing import AsyncIterator

from .adb import Adb

log = logging.getLogger(__name__)

SCRCPY_REMOTE_PATH = "/data/local/tmp/omni-scrcpy-server.jar"
DEVICE_META_LEN = 64
CODEC_META_LEN = 12  # codec_id u32 + width u32 + height u32
# Scrcpy v2.x: server connects back to localabstract:scrcpy_<scid>.
# scid is an 8-hex-digit session ID; we generate a fresh one per stream.


@dataclass
class StreamParams:
    max_size: int = 1280
    bitrate: int = 4_000_000
    max_fps: int = 30


class ScrcpyStream:
    """One running scrcpy-server bound to one device. Async iterator of H.264 frames."""

    def __init__(self, adb: Adb, serial: str, server_jar: Path, server_version: str = "2.4") -> None:
        self.adb = adb
        self.serial = serial
        self.server_jar = server_jar
        self.server_version = server_version
        self.params = StreamParams()

        # Fresh session id per stream so concurrent streams don't share a socket name.
        self._scid: str = f"{secrets.randbits(31):08x}"  # 8 hex chars, top bit 0 (scrcpy req)
        self._socket_name: str = f"scrcpy_{self._scid}"
        self._listen_port: int = 0
        self._listen_sock: socket.socket | None = None
        self._stream_sock: socket.socket | None = None
        self._server_proc: asyncio.subprocess.Process | None = None
        self._started = False

    async def start(self, params: StreamParams | None = None) -> None:
        if self._started:
            return
        if params:
            self.params = params
        if not self.server_jar.exists():
            raise FileNotFoundError(
                f"scrcpy-server.jar not found at {self.server_jar}. "
                "Download from https://github.com/Genymobile/scrcpy/releases and place it there."
            )

        # 1. push jar
        r = await self.adb.push(self.serial, str(self.server_jar), SCRCPY_REMOTE_PATH)
        if not r.ok:
            raise RuntimeError(f"push scrcpy-server failed: {r.stderr}")

        # 2. open local listener on an ephemeral port
        self._listen_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self._listen_sock.setblocking(False)
        self._listen_sock.bind(("127.0.0.1", 0))
        self._listen_sock.listen(1)
        self._listen_port = self._listen_sock.getsockname()[1]

        # 3. reverse tunnel: device-side localabstract:scrcpy_<scid> -> our local port.
        # The socket name MUST match what scrcpy server v2.x derives from scid; otherwise
        # the server connects to a socket nobody is listening on and we time out.
        remote = f"localabstract:{self._socket_name}"
        r = await self.adb.reverse(self.serial, remote, f"tcp:{self._listen_port}")
        if not r.ok:
            raise RuntimeError(f"adb reverse failed: {r.stderr}")

        # 4. spawn scrcpy-server on device
        server_cmd = (
            f"CLASSPATH={SCRCPY_REMOTE_PATH} app_process / com.genymobile.scrcpy.Server "
            f"{self.server_version} "
            f"scid={self._scid} "
            f"log_level=info "
            f"max_size={self.params.max_size} "
            f"video_bit_rate={self.params.bitrate} "
            f"max_fps={self.params.max_fps} "
            f"tunnel_forward=false "
            f"audio=false "
            f"control=false "
            f"cleanup=false "
            f"send_device_meta=true "
            f"send_frame_meta=true"
        )
        self._server_proc = await asyncio.create_subprocess_exec(
            "adb", "-s", self.serial, "shell", server_cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        # Pump server logs in the background so the pipe doesn't fill up.
        asyncio.create_task(self._drain_server_logs(), name=f"scrcpy-log-{self.serial}")

        # 5. accept the inbound connection
        loop = asyncio.get_running_loop()
        try:
            client_sock, _ = await asyncio.wait_for(loop.sock_accept(self._listen_sock), timeout=10)
        except asyncio.TimeoutError as e:
            # Pull any stderr scrcpy produced so the user sees the real cause.
            stderr_tail = ""
            if self._server_proc and self._server_proc.stderr:
                try:
                    data = await asyncio.wait_for(self._server_proc.stderr.read(2048), timeout=0.5)
                    stderr_tail = data.decode(errors="replace").strip()
                except Exception:
                    pass
            hint = f" — scrcpy stderr: {stderr_tail}" if stderr_tail else ""
            raise RuntimeError(f"scrcpy-server never connected back (socket={self._socket_name}){hint}") from e
        client_sock.setblocking(False)
        self._stream_sock = client_sock

        # 6. read device meta (64 bytes, device name)
        await self._recv_exact(DEVICE_META_LEN)

        # 7. read codec meta (12 bytes: codec_id u32, width u32, height u32).
        # Scrcpy v2.x sends this once per track BEFORE the first frame_meta header.
        # Missing this read mis-aligns the parser by 12 bytes, every subsequent
        # `size` field is wrong, and the decoder gets garbage.
        codec_meta = await self._recv_exact(CODEC_META_LEN)
        codec_id, width, height = struct.unpack(">III", codec_meta)
        # codec_id is a fourcc packed as u32 ('h264' -> 0x68323634)
        codec_fourcc = codec_id.to_bytes(4, "big").decode(errors="replace")
        log.info("scrcpy codec=%s size=%dx%d", codec_fourcc, width, height)

        self._started = True
        log.info("scrcpy stream started for %s on port %d", self.serial, self._listen_port)

    async def frames(self) -> AsyncIterator[tuple[int, bytes]]:
        """Async iterator of (pts_us, h264_chunk)."""
        while self._started:
            try:
                header = await self._recv_exact(12)
            except (ConnectionError, asyncio.IncompleteReadError):
                break
            pts, size = struct.unpack(">QI", header)
            # high bit of pts marks a config packet; we keep it as the consumer may care.
            payload = await self._recv_exact(size)
            yield pts, payload

    async def stop(self) -> None:
        self._started = False
        if self._stream_sock:
            with suppress(OSError):
                self._stream_sock.close()
            self._stream_sock = None
        if self._listen_sock:
            with suppress(OSError):
                self._listen_sock.close()
            self._listen_sock = None
        if self._server_proc and self._server_proc.returncode is None:
            with suppress(ProcessLookupError):
                self._server_proc.terminate()
            with suppress(Exception):
                await asyncio.wait_for(self._server_proc.wait(), timeout=3)
        self._server_proc = None
        with suppress(Exception):
            await self.adb.reverse_remove(self.serial, f"localabstract:{self._socket_name}")
        log.info("scrcpy stream stopped for %s", self.serial)

    async def _recv_exact(self, n: int) -> bytes:
        assert self._stream_sock is not None
        loop = asyncio.get_running_loop()
        buf = bytearray()
        while len(buf) < n:
            chunk = await loop.sock_recv(self._stream_sock, n - len(buf))
            if not chunk:
                raise ConnectionError("scrcpy stream closed")
            buf.extend(chunk)
        return bytes(buf)

    async def _drain_server_logs(self) -> None:
        if not self._server_proc or not self._server_proc.stderr:
            return
        while True:
            line = await self._server_proc.stderr.readline()
            if not line:
                return
            log.debug("scrcpy[%s]: %s", self.serial, line.decode(errors="replace").rstrip())
