from __future__ import annotations

import logging
import socket
from dataclasses import replace
from pathlib import Path

import typer
import uvicorn

from .config import Settings, load_settings
from .server import build_app

app = typer.Typer(add_completion=False, help="Omni remote test-device agent")


@app.command()
def main(
    config: Path = typer.Option(None, "--config", "-c", help="Path to config.json (default: ./config.json or <agent>/config.json)"),
    host: str = typer.Option(None, help="Bind host (overrides config)"),
    port: int = typer.Option(None, help="Bind port (overrides config)"),
    token: str = typer.Option(None, help="Shared bearer token (overrides config)"),
    node_id: str = typer.Option(None, help="Human-readable node id (overrides config)"),
    log_level: str = typer.Option("info", help="trace|debug|info|warning|error"),
) -> None:
    """Start the Omni agent.

    Precedence (highest first): CLI flags > config.json > built-in defaults.
    If no node_id is set anywhere, falls back to the machine hostname.
    """
    logging.basicConfig(
        level=log_level.upper(),
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )
    log = logging.getLogger("omni.cli")

    settings, used_path = load_settings(config)
    if used_path:
        log.info("loaded config from %s", used_path)

    # Apply CLI overrides
    overrides: dict = {}
    if host is not None: overrides["host"] = host
    if port is not None: overrides["port"] = port
    if token is not None: overrides["token"] = token
    if node_id is not None: overrides["node_id"] = node_id
    if overrides:
        settings = replace(settings, **overrides)

    # Final fallback: hostname for node_id if still default
    if settings.node_id == "unnamed-node":
        settings = replace(settings, node_id=socket.gethostname())

    log.info(
        "config: host=%s port=%d node_id=%s token=%s",
        settings.host, settings.port, settings.node_id, "***" if settings.token else "(none)",
    )

    application = build_app(settings)
    uvicorn.run(application, host=settings.host, port=settings.port, log_level=log_level)


if __name__ == "__main__":
    app()
