"""Input events from the local UI → ADB.

Coordinates arrive normalised to [0, 1] so the UI never has to know about pixel sizes.
We translate to absolute pixels at dispatch time, batching where possible.
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass

from .adb import Adb

log = logging.getLogger(__name__)


@dataclass
class InputForwarder:
    adb: Adb

    async def dispatch(self, serial: str, event: dict, width: int, height: int) -> None:
        kind = event.get("kind")
        try:
            if kind == "tap":
                x = int(float(event["x"]) * width)
                y = int(float(event["y"]) * height)
                await self.adb.shell(serial, f"input tap {x} {y}")
            elif kind == "swipe":
                x1 = int(float(event["x1"]) * width)
                y1 = int(float(event["y1"]) * height)
                x2 = int(float(event["x2"]) * width)
                y2 = int(float(event["y2"]) * height)
                dur = int(event.get("durationMs", 200))
                await self.adb.shell(serial, f"input swipe {x1} {y1} {x2} {y2} {dur}")
            elif kind == "key":
                kc = event["keycode"]
                await self.adb.shell(serial, f"input keyevent {kc}")
            elif kind == "text":
                txt = str(event.get("text", "")).replace(" ", "%s").replace("'", "")
                await self.adb.shell(serial, f"input text '{txt}'")
            else:
                log.warning("unknown input kind: %s", kind)
        except Exception:
            log.exception("input dispatch failed on %s", serial)


# Coalesce rapid-fire moves so we don't flood adb. Each device gets its own task.
class CoalescingDispatcher:
    def __init__(self, adb: Adb) -> None:
        self._fwd = InputForwarder(adb)
        self._queues: dict[str, asyncio.Queue[tuple[dict, int, int]]] = {}
        self._tasks: dict[str, asyncio.Task] = {}

    def submit(self, serial: str, event: dict, width: int, height: int) -> None:
        q = self._queues.get(serial)
        if q is None:
            q = asyncio.Queue(maxsize=64)
            self._queues[serial] = q
            self._tasks[serial] = asyncio.create_task(self._drain(serial, q), name=f"input-{serial}")
        try:
            q.put_nowait((event, width, height))
        except asyncio.QueueFull:
            log.warning("input queue full for %s, dropping event", serial)

    async def _drain(self, serial: str, q: asyncio.Queue) -> None:
        while True:
            event, w, h = await q.get()
            await self._fwd.dispatch(serial, event, w, h)

    async def stop(self) -> None:
        for t in self._tasks.values():
            t.cancel()
        for t in self._tasks.values():
            try:
                await t
            except asyncio.CancelledError:
                pass
        self._tasks.clear()
        self._queues.clear()
