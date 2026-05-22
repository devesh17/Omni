"""FastAPI app + WebSocket session loop.

One WebSocket per local-app connection. Multiple connections allowed (e.g. observer
session for another teammate), each gets its own per-device streams.
"""

from __future__ import annotations

import asyncio
import json
import logging
import uuid
from typing import Any

from fastapi import FastAPI, Query, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware

from . import __version__
from .actions import Actions
from .adb import Adb
from .config import Settings
from .devices import DeviceRegistry
from .input_fwd import CoalescingDispatcher
from .scrcpy_stream import ScrcpyStream, StreamParams
from .webrtc import ScrcpyVideoTrack, WebRTCSession

log = logging.getLogger(__name__)


def build_app(settings: Settings) -> FastAPI:
    app = FastAPI(title="Omni Agent", version=__version__)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    adb = Adb(settings.adb_path)
    registry = DeviceRegistry(adb=adb)
    actions = Actions(adb)
    input_dispatch = CoalescingDispatcher(adb)

    @app.on_event("startup")
    async def _startup() -> None:
        await registry.start()
        log.info("Omni agent %s ready on %s:%d (node=%s)", __version__, settings.host, settings.port, settings.node_id)

    @app.on_event("shutdown")
    async def _shutdown() -> None:
        await registry.stop()
        await input_dispatch.stop()

    @app.get("/healthz")
    async def healthz() -> dict:
        return {"ok": True, "version": __version__, "nodeId": settings.node_id}

    @app.websocket("/ws")
    async def ws_endpoint(websocket: WebSocket, token: str = Query(default="")) -> None:
        if settings.token and token != settings.token:
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return
        await websocket.accept()
        session = ClientSession(websocket, settings, adb, registry, actions, input_dispatch)
        try:
            await session.run()
        except WebSocketDisconnect:
            log.info("client disconnected")
        finally:
            await session.close()

    return app


class ClientSession:
    """All state owned by one local-app connection."""

    def __init__(
        self,
        ws: WebSocket,
        settings: Settings,
        adb: Adb,
        registry: DeviceRegistry,
        actions: Actions,
        input_dispatch: CoalescingDispatcher,
    ) -> None:
        self.ws = ws
        self.settings = settings
        self.adb = adb
        self.registry = registry
        self.actions = actions
        self.input_dispatch = input_dispatch
        self.streams: dict[str, ScrcpyStream] = {}
        self.rtc: dict[str, WebRTCSession] = {}
        self._send_lock = asyncio.Lock()
        self._closed = False

    async def run(self) -> None:
        await self._send({
            "type": "welcome",
            "agentVersion": __version__,
            "nodeId": self.settings.node_id,
            "capabilities": ["scrcpy", "input", "actions", "shell"],
        })

        async def on_device_change(devs):
            await self._send({"type": "devices", "devices": [d.to_dict() for d in devs]})
        self.registry.on_change(on_device_change)

        # Push initial device list
        await self._send({"type": "devices", "devices": [d.to_dict() for d in self.registry.all()]})

        while not self._closed:
            raw = await self.ws.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                await self._send({"type": "error", "message": "invalid json"})
                continue
            asyncio.create_task(self._handle(msg))

    async def _handle(self, msg: dict[str, Any]) -> None:
        mtype = msg.get("type")
        mid = msg.get("id")
        try:
            if mtype == "ping":
                await self._reply(mid, {"type": "pong"})
            elif mtype == "list_devices":
                devs = await self.registry.refresh_now()
                await self._reply(mid, {"type": "devices", "devices": [d.to_dict() for d in devs]})
            elif mtype == "action":
                await self._handle_action(mid, msg)
            elif mtype == "input":
                await self._handle_input(msg)
            elif mtype == "start_stream":
                await self._handle_start_stream(mid, msg)
            elif mtype == "stop_stream":
                await self._handle_stop_stream(mid, msg)
            elif mtype == "webrtc_answer":
                await self._handle_answer(msg)
            elif mtype == "webrtc_ice":
                rtc = self.rtc.get(msg.get("deviceId", ""))
                if rtc:
                    await rtc.add_ice(msg.get("candidate") or {})
            elif mtype == "hello":
                pass  # already sent welcome
            else:
                await self._reply(mid, {"type": "error", "message": f"unknown type: {mtype}"})
        except Exception as e:
            log.exception("handler %s failed", mtype)
            await self._reply(mid, {"type": "error", "message": str(e)})

    async def _handle_action(self, mid: str | None, msg: dict) -> None:
        device_ids: list[str] = list(msg.get("deviceIds") or [])
        action: str = msg.get("action", "")
        args: dict = msg.get("args") or {}

        async def run_one(serial: str) -> dict:
            outcome = await self.actions.execute(serial, action, args)
            return {
                "type": "action_result",
                "id": mid,
                "deviceId": serial,
                "ok": outcome.ok,
                "output": outcome.output,
                "error": outcome.error,
            }

        results = await asyncio.gather(*(run_one(s) for s in device_ids), return_exceptions=False)
        for r in results:
            await self._send(r)

    async def _handle_input(self, msg: dict) -> None:
        device_id = msg.get("deviceId", "")
        event = msg.get("event") or {}
        dev = self.registry.get(device_id)
        if not dev:
            return
        self.input_dispatch.submit(device_id, event, dev.width, dev.height)

    async def _handle_start_stream(self, mid: str | None, msg: dict) -> None:
        device_id = msg.get("deviceId", "")
        if device_id in self.streams:
            await self._reply(mid, {"type": "stream_started", "deviceId": device_id})
            return
        dev = self.registry.get(device_id)
        if not dev:
            await self._reply(mid, {"type": "error", "message": f"unknown device {device_id}"})
            return
        params = StreamParams(
            max_size=int(msg.get("maxSize") or self.settings.default_max_size),
            bitrate=int(msg.get("maxBitrate") or self.settings.default_max_bitrate),
        )
        stream = ScrcpyStream(self.adb, device_id, self.settings.scrcpy_server_jar, self.settings.scrcpy_server_version)
        await stream.start(params)
        self.streams[device_id] = stream

        track = ScrcpyVideoTrack(stream)
        await track.start()
        rtc = WebRTCSession(device_id, track)
        self.rtc[device_id] = rtc
        offer = await rtc.create_offer()

        await self._send({"type": "stream_started", "deviceId": device_id})
        await self._send({
            "type": "webrtc_offer",
            "deviceId": device_id,
            "sdp": offer.sdp,
        })

    async def _handle_stop_stream(self, mid: str | None, msg: dict) -> None:
        device_id = msg.get("deviceId", "")
        rtc = self.rtc.pop(device_id, None)
        stream = self.streams.pop(device_id, None)
        if rtc:
            await rtc.close()
        if stream:
            await stream.stop()
        await self._send({"type": "stream_stopped", "deviceId": device_id})

    async def _handle_answer(self, msg: dict) -> None:
        device_id = msg.get("deviceId", "")
        rtc = self.rtc.get(device_id)
        if not rtc:
            return
        await rtc.apply_answer(msg.get("sdp", ""))

    async def _reply(self, mid: str | None, payload: dict) -> None:
        if mid:
            payload = {**payload, "id": mid}
        await self._send(payload)

    async def _send(self, payload: dict) -> None:
        async with self._send_lock:
            try:
                await self.ws.send_text(json.dumps(payload))
            except Exception:
                self._closed = True

    async def close(self) -> None:
        self._closed = True
        for rtc in self.rtc.values():
            await rtc.close()
        for stream in self.streams.values():
            await stream.stop()
        self.streams.clear()
        self.rtc.clear()
