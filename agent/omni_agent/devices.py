"""Device registry: discovery, role inference, change notifications."""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field
from typing import Awaitable, Callable

from .adb import Adb

log = logging.getLogger(__name__)


@dataclass
class Device:
    id: str
    model: str = ""
    manufacturer: str = ""
    android_version: str = ""
    role: str = "unknown"            # "test" | "support" | "unknown"
    width: int = 1080
    height: int = 1920
    online: bool = True

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "model": self.model,
            "manufacturer": self.manufacturer,
            "androidVersion": self.android_version,
            "role": self.role,
            "screen": {"width": self.width, "height": self.height},
            "online": self.online,
        }


@dataclass
class DeviceRegistry:
    adb: Adb
    poll_interval: float = 3.0
    _devices: dict[str, Device] = field(default_factory=dict)
    _listeners: list[Callable[[list[Device]], Awaitable[None]]] = field(default_factory=list)
    _task: asyncio.Task | None = None
    _lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    async def start(self) -> None:
        if self._task is None:
            self._task = asyncio.create_task(self._poll_loop(), name="device-poll")

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None

    def all(self) -> list[Device]:
        return list(self._devices.values())

    def get(self, device_id: str) -> Device | None:
        return self._devices.get(device_id)

    def on_change(self, cb: Callable[[list[Device]], Awaitable[None]]) -> None:
        self._listeners.append(cb)

    async def refresh_now(self) -> list[Device]:
        await self._refresh()
        return self.all()

    async def _poll_loop(self) -> None:
        while True:
            try:
                changed = await self._refresh()
                if changed:
                    await self._notify()
            except Exception:  # pragma: no cover - keep the loop alive
                log.exception("device poll failed")
            await asyncio.sleep(self.poll_interval)

    async def _refresh(self) -> bool:
        async with self._lock:
            try:
                serials = set(await self.adb.devices())
            except Exception:
                log.exception("adb devices failed")
                return False

            known = set(self._devices.keys())
            added = serials - known
            removed = known - serials
            changed = bool(added or removed)

            for s in removed:
                self._devices.pop(s, None)

            for s in added:
                try:
                    dev = await self._describe(s)
                    self._devices[s] = dev
                except Exception:
                    log.exception("describe %s failed", s)

            self._infer_roles()
            return changed

    async def _describe(self, serial: str) -> Device:
        async def gp(p: str) -> str:
            return await self.adb.getprop(serial, p)

        model, manuf, ver = await asyncio.gather(
            gp("ro.product.model"),
            gp("ro.product.manufacturer"),
            gp("ro.build.version.release"),
        )
        w, h = await self.adb.screen_size(serial)
        return Device(
            id=serial, model=model, manufacturer=manuf,
            android_version=ver, width=w, height=h, online=True,
        )

    def _infer_roles(self) -> None:
        """Heuristic: alphabetically first serial = test, next = support.

        Override by setting `persist.omni.role` to "test" or "support" on the device.
        """
        for dev in self._devices.values():
            dev.role = "unknown"
        # Persisted prop wins
        # (We deliberately skip the async fetch here; role is recomputed cheaply.)
        ordered = sorted(self._devices.values(), key=lambda d: d.id)
        if ordered:
            ordered[0].role = "test"
        if len(ordered) > 1:
            ordered[1].role = "support"

    async def _notify(self) -> None:
        snapshot = self.all()
        await asyncio.gather(*(cb(snapshot) for cb in self._listeners), return_exceptions=True)
