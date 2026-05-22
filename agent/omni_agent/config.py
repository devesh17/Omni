from __future__ import annotations

import json
import logging
from dataclasses import dataclass, fields, replace
from pathlib import Path

log = logging.getLogger(__name__)

DEFAULT_CONFIG_PATHS = (
    Path("config.json"),
    Path(__file__).resolve().parent.parent / "config.json",
)


@dataclass(frozen=True)
class Settings:
    host: str = "0.0.0.0"
    port: int = 8765
    token: str = ""
    node_id: str = "unnamed-node"
    adb_path: str = "adb"
    scrcpy_server_jar: Path = Path(__file__).resolve().parent.parent / "vendor" / "scrcpy-server.jar"
    scrcpy_server_version: str = "2.4"
    default_max_bitrate: int = 4_000_000
    default_max_size: int = 1280

    @classmethod
    def from_json(cls, path: Path) -> "Settings":
        """Load settings from a JSON file. Unknown keys are ignored, missing keys get defaults.

        Field names accept either snake_case (`node_id`) or camelCase (`nodeId`) to be friendly.
        """
        raw = json.loads(path.read_text(encoding="utf-8"))
        return _apply(cls(), raw)


def _apply(base: Settings, raw: dict) -> Settings:
    if not isinstance(raw, dict):
        return base
    valid_names = {f.name for f in fields(Settings)}
    overrides: dict = {}
    for k, v in raw.items():
        snake = _camel_to_snake(k)
        if snake not in valid_names or v is None:
            continue
        # Coerce path fields
        if snake == "scrcpy_server_jar":
            overrides[snake] = Path(v)
        else:
            overrides[snake] = v
    return replace(base, **overrides)


def _camel_to_snake(s: str) -> str:
    out: list[str] = []
    for i, ch in enumerate(s):
        if ch.isupper() and i > 0:
            out.append("_")
        out.append(ch.lower())
    return "".join(out)


def load_settings(explicit_path: Path | None = None) -> tuple[Settings, Path | None]:
    """Load Settings from JSON if available. Returns (settings, path_used)."""
    candidates = [explicit_path] if explicit_path else list(DEFAULT_CONFIG_PATHS)
    for path in candidates:
        if path and path.exists():
            try:
                return Settings.from_json(path), path
            except Exception:
                log.exception("failed to read config %s — falling back to defaults", path)
                return Settings(), None
    return Settings(), None
