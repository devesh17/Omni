# Omni

Remote test-device control for the testing team. Replaces the workflow of "RDP into a remote PC, open Wizer, click around" with a single local desktop app that connects to one or more remote nodes (London, Singapore, …), mirrors the phones live, and dispatches actions in parallel across every selected device.

## What you get

- **Local desktop app** (Electron + React + TypeScript). Open it on your office PC, add nodes, see every phone live in a grid, click to control them.
- **Remote node agent** (Python + FastAPI). Runs on the PC at the remote site that has the test phones tethered over USB. Speaks WebSocket for control and WebRTC for video.
- **Local mode**. Toggle on the UI to skip the network entirely and drive phones plugged into the laptop you're holding.
- **Parallel actions**. Flight-mode / mobile-data / MO call / MT call / accept / end — fire once, runs on every selected device across every connected node simultaneously.

## Architecture

```
┌──────────────────────────┐               ┌────────────────────────────┐
│  Local app (Electron)    │               │  Remote PC — London node   │
│  ─ React UI              │  WebSocket    │  ─ Python agent (FastAPI)  │
│  ─ NodeClient × N        │◄─────────────►│  ─ ADB over USB            │
│  ─ WebRTC video tiles    │   WebRTC      │  ─ scrcpy-server → H.264   │
│                          │◄═════════════►│     → aiortc → WebRTC      │
└──────────────────────────┘               │  ─ Test device + Support   │
                                           │     device (Android)       │
                                           └────────────────────────────┘
                  ▲
                  │  same protocol, loopback
                  ▼
                ┌────────────────────────────┐
                │  Local agent (same Python) │
                │  ─ phones via USB on this  │
                │    laptop (Local mode)     │
                └────────────────────────────┘
```

The local app and the remote agent speak the **same protocol** — "local mode" is just an embedded agent running on `127.0.0.1`. See [docs/protocol.md](docs/protocol.md).

## Repo layout

```
omni/
├── agent/              Python agent (FastAPI + aiortc + ADB)
│   ├── omni_agent/
│   └── pyproject.toml
├── local/              Electron + React + TypeScript desktop app
│   ├── electron/
│   ├── src/
│   └── package.json
├── docs/
│   └── protocol.md     Wire protocol between local app and agent
└── README.md
```

## Quick start

Prereqs: see [PREREQUISITES.txt](PREREQUISITES.txt) for the full list. Short version: **Python 3.11+**, **Node 20+**, **`adb`** on PATH, **`scrcpy-server.jar`** at `agent/vendor/scrcpy-server.jar`.

On each agent PC, copy [`agent/config.example.json`](agent/config.example.json) to `agent/config.json` and set `node_id` + `token` for that site. The agent auto-loads it on startup.

### Option A — one-click (Windows)

From the repo root:

```bat
start.bat
```

Opens two consoles: the agent on `:8765` and the local Electron app. First launch will set up the Python venv and run `npm install` automatically; later launches just start.

To run them independently:

```bat
agent\run.bat                                      :: defaults to 0.0.0.0:8765, no token
agent\run.bat --port 8765 --token mysecret         :: with a shared token
agent\run.bat --node-id london-01 --token mysecret :: name the node

local\run.bat            :: dev mode (Vite + Electron)
local\run.bat build      :: production build
local\run.bat package    :: build + Electron installer
```

### Option B — manual (cross-platform)

```powershell
# Agent
cd agent
python -m venv .venv
.\.venv\Scripts\Activate.ps1   # macOS/Linux: source .venv/bin/activate
pip install -e .
omni-agent --host 0.0.0.0 --port 8765 --token mysecret

# Local app, in another terminal
cd local
npm install
npm run electron:dev
```

### Using it

- In the app, click **Add node** and enter `wss://london-node:8765/ws` + the shared token. The phones on that node appear as tiles. Select the tiles you want, then use the bottom action bar.
- For local mode, flip the **Local** toggle in the header — the app automatically spawns an embedded agent and shows phones plugged into your laptop.
- New phone plugged in after the app is open? Click the **Refresh** button (header, sidebar, or per-node).

## Status

This is the foundation cut: protocol, agent, UI shell, action dispatch, state, and the WebRTC plumbing wired end-to-end. Things that are working: device discovery, action commands over ADB (flight-mode, data, calls), parallel dispatch, the full UI, WS reconnection, and the WebRTC signaling handshake. Things you should expect to tune for your environment: the scrcpy video pipeline (codec params, bitrate, the H.264-frame → aiortc track adapter), and TURN config if your nodes sit behind symmetric NAT.

See [docs/protocol.md](docs/protocol.md) for the wire spec if you want to extend it.
