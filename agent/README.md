# omni-agent

Python service that runs on a remote (or local) PC with Android phones tethered over USB. Speaks the Omni wire protocol over WebSocket and streams device video over WebRTC.

## Prereqs

- Python 3.11+
- `adb` on PATH, phones authorised
- `scrcpy-server.jar` from a matching scrcpy release (https://github.com/Genymobile/scrcpy/releases) placed at `vendor/scrcpy-server.jar`. Default expected version is `2.4`.

## Install & run

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e .
omni-agent --host 0.0.0.0 --port 8765 --token mysecret --node-id london-01
```

Or use `run.bat` which does the venv + install on first run.

Health check: `GET http://localhost:8765/healthz`.

## Per-site config

Copy `config.example.json` to `config.json` and edit. The agent auto-loads it on startup; CLI flags still override. Precedence: **CLI flag > config.json > built-in defaults > hostname fallback for `node_id`**.

```json
{
  "node_id": "london-01",
  "port": 8765,
  "token": "shared-secret"
}
```

Both snake_case (`node_id`) and camelCase (`nodeId`) keys are accepted.

## Layout

| File | Purpose |
|---|---|
| `cli.py` | Typer entrypoint |
| `server.py` | FastAPI app + WebSocket session loop |
| `devices.py` | Async device registry with polling |
| `adb.py` | Async wrapper around the `adb` CLI |
| `actions.py` | Flight-mode / data / call / key actions over ADB |
| `input_fwd.py` | Coalesced touch / swipe / key forwarding |
| `scrcpy_stream.py` | Spawns scrcpy-server, reads H.264 over reverse-tunnel socket |
| `webrtc.py` | aiortc PeerConnection + PyAV decode → VideoStreamTrack |
| `config.py` | Settings dataclass |

## Notes

- `cmd connectivity airplane-mode` requires Android 7+. We fall back to `settings put + broadcast` for older. Some OEMs lock the broadcast — those need root.
- `make_call` uses `am start ACTION_CALL`; the device must have the dialer permission granted.
- The role inference (`test` / `support`) is just "first serial alphabetically wins" today. Override per-device by setting `persist.omni.role` if you want it deterministic — extending `_infer_roles` to read that takes ~5 lines.
