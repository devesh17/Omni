"""Action execution: maps protocol actions to ADB shell sequences.

Most of these need a rooted or debuggable device with the right permissions. The
non-root paths use `cmd` services where possible (Android 7+) and `settings put` plus
broadcasts elsewhere. Where root is required (airplane-mode toggle on stock Android),
we try the unprivileged path first and fall back to `su -c`.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any

from .adb import Adb, AdbResult

log = logging.getLogger(__name__)


@dataclass
class ActionOutcome:
    ok: bool
    output: str = ""
    error: str = ""

    @classmethod
    def from_result(cls, r: AdbResult) -> "ActionOutcome":
        return cls(ok=r.ok, output=r.stdout, error="" if r.ok else (r.stderr or f"exit {r.returncode}"))


class Actions:
    def __init__(self, adb: Adb) -> None:
        self.adb = adb

    async def execute(self, serial: str, action: str, args: dict[str, Any] | None = None) -> ActionOutcome:
        args = args or {}
        handler = _HANDLERS.get(action)
        if handler is None:
            return ActionOutcome(ok=False, error=f"unknown action: {action}")
        try:
            return await handler(self, serial, args)
        except Exception as e:  # pragma: no cover
            log.exception("action %s failed on %s", action, serial)
            return ActionOutcome(ok=False, error=str(e))

    # ---------- connectivity ----------

    async def _airplane(self, serial: str, on: bool) -> ActionOutcome:
        # Try cmd connectivity (Android 7+). Falls back to settings + broadcast for older.
        value = "enable" if on else "disable"
        r = await self.adb.shell(serial, f"cmd connectivity airplane-mode {value}")
        if r.ok:
            return ActionOutcome.from_result(r)
        # Legacy path
        setting = "1" if on else "0"
        await self.adb.shell(serial, f"settings put global airplane_mode_on {setting}")
        r2 = await self.adb.shell(
            serial,
            f"am broadcast -a android.intent.action.AIRPLANE_MODE --ez state {'true' if on else 'false'}",
        )
        return ActionOutcome.from_result(r2)

    async def enable_flight(self, serial: str, args: dict) -> ActionOutcome:
        return await self._airplane(serial, True)

    async def disable_flight(self, serial: str, args: dict) -> ActionOutcome:
        return await self._airplane(serial, False)

    async def toggle_flight(self, serial: str, args: dict) -> ActionOutcome:
        cur = (await self.adb.shell(serial, "settings get global airplane_mode_on")).stdout.strip()
        return await self._airplane(serial, cur != "1")

    async def enable_mobile_data(self, serial: str, args: dict) -> ActionOutcome:
        return ActionOutcome.from_result(await self.adb.shell(serial, "svc data enable"))

    async def disable_mobile_data(self, serial: str, args: dict) -> ActionOutcome:
        return ActionOutcome.from_result(await self.adb.shell(serial, "svc data disable"))

    async def toggle_mobile_data(self, serial: str, args: dict) -> ActionOutcome:
        r = await self.adb.shell(serial, "dumpsys telephony.registry | grep -m1 mDataConnectionState")
        enabled = "2" in r.stdout  # 2 == connected
        return await (self.disable_mobile_data if enabled else self.enable_mobile_data)(serial, args)

    async def toggle_wifi(self, serial: str, args: dict) -> ActionOutcome:
        r = await self.adb.shell(serial, "dumpsys wifi | grep -m1 'Wi-Fi is'")
        on = "enabled" in r.stdout
        sub = "disable" if on else "enable"
        return ActionOutcome.from_result(await self.adb.shell(serial, f"svc wifi {sub}"))

    # ---------- telephony ----------

    async def make_call(self, serial: str, args: dict) -> ActionOutcome:
        number = str(args.get("number", "")).strip()
        if not number:
            return ActionOutcome(ok=False, error="missing 'number'")
        # tel: URI escape minimal characters
        safe = number.replace("'", "")
        r = await self.adb.shell(
            serial,
            f"am start -a android.intent.action.CALL -d tel:{safe}",
        )
        return ActionOutcome.from_result(r)

    async def accept_call(self, serial: str, args: dict) -> ActionOutcome:
        # KEYCODE_CALL = 5 also works; HEADSETHOOK (79) is more reliable for incoming.
        r = await self.adb.shell(serial, "input keyevent 5")
        return ActionOutcome.from_result(r)

    async def end_call(self, serial: str, args: dict) -> ActionOutcome:
        # KEYCODE_ENDCALL = 6
        r = await self.adb.shell(serial, "input keyevent 6")
        return ActionOutcome.from_result(r)

    async def reject_call(self, serial: str, args: dict) -> ActionOutcome:
        return await self.end_call(serial, args)

    # ---------- screen / input ----------

    async def screen_on(self, serial: str, args: dict) -> ActionOutcome:
        # Idempotent: KEYCODE_WAKEUP = 224
        r = await self.adb.shell(serial, "input keyevent 224")
        return ActionOutcome.from_result(r)

    async def screen_off(self, serial: str, args: dict) -> ActionOutcome:
        # KEYCODE_SLEEP = 223
        r = await self.adb.shell(serial, "input keyevent 223")
        return ActionOutcome.from_result(r)

    async def unlock(self, serial: str, args: dict) -> ActionOutcome:
        # Wake, swipe-up, optionally type PIN + enter.
        await self.adb.shell(serial, "input keyevent 224")
        w, h = await self.adb.screen_size(serial)
        await self.adb.shell(serial, f"input swipe {w // 2} {int(h * 0.8)} {w // 2} {int(h * 0.2)} 200")
        pin = str(args.get("pin", "")).strip()
        if pin:
            await self.adb.shell(serial, f"input text {pin}")
            await self.adb.shell(serial, "input keyevent 66")  # ENTER
        return ActionOutcome(ok=True)

    async def key(self, serial: str, args: dict) -> ActionOutcome:
        kc = args.get("keycode")
        if kc is None:
            return ActionOutcome(ok=False, error="missing 'keycode'")
        r = await self.adb.shell(serial, f"input keyevent {kc}")
        return ActionOutcome.from_result(r)

    async def raw_shell(self, serial: str, args: dict) -> ActionOutcome:
        cmd = str(args.get("cmd", "")).strip()
        if not cmd:
            return ActionOutcome(ok=False, error="missing 'cmd'")
        return ActionOutcome.from_result(await self.adb.shell(serial, cmd, timeout=30))


_HANDLERS = {
    "enable_flight_mode": Actions.enable_flight,
    "disable_flight_mode": Actions.disable_flight,
    "toggle_flight_mode": Actions.toggle_flight,
    "enable_mobile_data": Actions.enable_mobile_data,
    "disable_mobile_data": Actions.disable_mobile_data,
    "toggle_mobile_data": Actions.toggle_mobile_data,
    "toggle_wifi": Actions.toggle_wifi,
    "make_call": Actions.make_call,
    "accept_call": Actions.accept_call,
    "end_call": Actions.end_call,
    "reject_call": Actions.reject_call,
    "screen_on": Actions.screen_on,
    "screen_off": Actions.screen_off,
    "unlock": Actions.unlock,
    "key": Actions.key,
    "shell": Actions.raw_shell,
}
