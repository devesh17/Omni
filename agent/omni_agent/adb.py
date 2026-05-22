"""Thin async wrapper around the `adb` CLI.

We shell out instead of using a Python ADB library because the CLI is the most reliable
surface for the operations we need (input injection, settings put, service call, reverse
tunnels for scrcpy) and ships with every Android tooling install.
"""

from __future__ import annotations

import asyncio
import shlex
from dataclasses import dataclass


@dataclass(frozen=True)
class AdbResult:
    ok: bool
    stdout: str
    stderr: str
    returncode: int


class AdbError(RuntimeError):
    pass


class Adb:
    def __init__(self, adb_path: str = "adb") -> None:
        self._adb = adb_path

    async def _run(self, *args: str, timeout: float = 15.0) -> AdbResult:
        proc = await asyncio.create_subprocess_exec(
            self._adb, *args,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        try:
            stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=timeout)
        except asyncio.TimeoutError:
            proc.kill()
            await proc.wait()
            raise AdbError(f"adb {' '.join(args)} timed out after {timeout}s")
        return AdbResult(
            ok=proc.returncode == 0,
            stdout=stdout.decode(errors="replace").strip(),
            stderr=stderr.decode(errors="replace").strip(),
            returncode=proc.returncode or 0,
        )

    async def devices(self) -> list[str]:
        """Return serials of currently-online devices."""
        res = await self._run("devices")
        if not res.ok:
            raise AdbError(res.stderr or "adb devices failed")
        serials: list[str] = []
        for line in res.stdout.splitlines()[1:]:
            line = line.strip()
            if not line:
                continue
            parts = line.split()
            if len(parts) >= 2 and parts[1] == "device":
                serials.append(parts[0])
        return serials

    async def getprop(self, serial: str, prop: str) -> str:
        res = await self._run("-s", serial, "shell", "getprop", prop)
        return res.stdout.strip()

    async def shell(self, serial: str, cmd: str, timeout: float = 15.0) -> AdbResult:
        return await self._run("-s", serial, "shell", cmd, timeout=timeout)

    async def shell_args(self, serial: str, *cmd: str, timeout: float = 15.0) -> AdbResult:
        return await self._run("-s", serial, "shell", *cmd, timeout=timeout)

    async def reverse(self, serial: str, remote: str, local: str) -> AdbResult:
        return await self._run("-s", serial, "reverse", remote, local)

    async def reverse_remove(self, serial: str, remote: str) -> AdbResult:
        return await self._run("-s", serial, "reverse", "--remove", remote)

    async def push(self, serial: str, local: str, remote: str) -> AdbResult:
        return await self._run("-s", serial, "push", local, remote, timeout=60)

    async def screen_size(self, serial: str) -> tuple[int, int]:
        res = await self.shell(serial, "wm size")
        # "Physical size: 1080x2400" or "Override size: 1080x2400"
        for line in res.stdout.splitlines():
            if ":" in line and "x" in line:
                try:
                    wh = line.split(":")[1].strip()
                    w, h = wh.split("x")
                    return int(w), int(h)
                except (ValueError, IndexError):
                    continue
        return 1080, 1920  # safe fallback


def shquote(s: str) -> str:
    return shlex.quote(s)
