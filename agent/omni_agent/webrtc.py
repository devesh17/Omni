"""WebRTC bridge: H.264 NAL stream → aiortc VideoStreamTrack via PyAV decode.

We decode the H.264 with PyAV on the agent side and re-publish the raw frames into a
VideoStreamTrack — aiortc will re-encode to VP8/H.264 for the browser. This is simpler
than negotiating a raw-H.264-passthrough track and avoids the codec compat headaches
when the receiver is Electron's bundled Chromium. CPU cost is modest at 720p/30.
"""

from __future__ import annotations

import asyncio
import fractions
import logging
import time
from typing import Optional

import av  # PyAV
from aiortc import MediaStreamTrack, RTCPeerConnection, RTCSessionDescription
from aiortc.contrib.media import MediaRelay
from av import VideoFrame

from .scrcpy_stream import ScrcpyStream

log = logging.getLogger(__name__)

VIDEO_CLOCK_RATE = 90000
VIDEO_PTIME = 1 / 30


class ScrcpyVideoTrack(MediaStreamTrack):
    """Drains H.264 chunks from a ScrcpyStream, decodes via PyAV, yields VideoFrames."""

    kind = "video"

    def __init__(self, stream: ScrcpyStream) -> None:
        super().__init__()
        self._stream = stream
        self._decoder = av.CodecContext.create("h264", "r")
        self._frame_queue: asyncio.Queue[VideoFrame] = asyncio.Queue(maxsize=8)
        self._reader_task: Optional[asyncio.Task] = None
        self._start_ts = time.time()
        self._frame_count = 0

    async def start(self) -> None:
        if self._reader_task is None:
            self._reader_task = asyncio.create_task(self._read_loop(), name="scrcpy-decode")

    async def _read_loop(self) -> None:
        chunks_seen = 0
        frames_decoded = 0
        last_report = 0
        try:
            async for _pts, chunk in self._stream.frames():
                chunks_seen += 1
                packet = av.Packet(chunk)
                try:
                    frames = self._decoder.decode(packet)
                except Exception as e:  # PyAV may raise av.error.* or generic
                    if chunks_seen <= 5 or chunks_seen % 60 == 0:
                        log.warning("decode error on chunk %d (%d bytes): %s", chunks_seen, len(chunk), e)
                    continue
                for frame in frames:
                    frames_decoded += 1
                    if self._frame_queue.full():
                        with contextlib_suppress():
                            self._frame_queue.get_nowait()
                    await self._frame_queue.put(frame)
                # Periodic health report so the user can see whether the pipeline is alive.
                if chunks_seen - last_report >= 60:
                    log.info("scrcpy decode: %d chunks in, %d frames out", chunks_seen, frames_decoded)
                    last_report = chunks_seen
        except Exception:
            log.exception("scrcpy decode loop crashed")
        finally:
            log.info("scrcpy decode loop ended: %d chunks in, %d frames out", chunks_seen, frames_decoded)
            await self._frame_queue.put(None)  # sentinel

    async def recv(self) -> VideoFrame:
        frame = await self._frame_queue.get()
        if frame is None:
            raise ConnectionError("scrcpy track ended")
        # pace to 30fps; aiortc respects pts/time_base
        self._frame_count += 1
        pts = int(self._frame_count * VIDEO_PTIME * VIDEO_CLOCK_RATE)
        frame.pts = pts
        frame.time_base = fractions.Fraction(1, VIDEO_CLOCK_RATE)
        return frame

    async def aclose(self) -> None:  # noqa: D401 — match aiortc convention
        if self._reader_task:
            self._reader_task.cancel()
            try:
                await self._reader_task
            except asyncio.CancelledError:
                pass


class _SuppressCtx:
    def __enter__(self): return self
    def __exit__(self, *a): return True

def contextlib_suppress():
    return _SuppressCtx()


class WebRTCSession:
    """Owns one RTCPeerConnection per device stream."""

    relay = MediaRelay()

    def __init__(self, device_id: str, track: ScrcpyVideoTrack) -> None:
        self.device_id = device_id
        self.pc = RTCPeerConnection()
        self.track = track
        self.pc.addTrack(self.relay.subscribe(track))

    async def create_offer(self) -> RTCSessionDescription:
        offer = await self.pc.createOffer()
        await self.pc.setLocalDescription(offer)
        return self.pc.localDescription

    async def apply_answer(self, sdp: str, type_: str = "answer") -> None:
        await self.pc.setRemoteDescription(RTCSessionDescription(sdp=sdp, type=type_))

    async def add_ice(self, candidate_dict: dict) -> None:
        # aiortc's auto-trickle generally works without explicit candidates; accept anyway.
        pass

    async def close(self) -> None:
        await self.track.aclose()
        await self.pc.close()
