# Omni — User Manual

A step-by-step guide for anyone setting up Omni on a fresh PC for the first time.

This manual assumes **zero prior knowledge**. Every command is spelled out. Every gotcha that has bitten us during real setup is called out in the **"Watch out"** boxes — read those even if you skim everything else.

---

## Table of contents

1. [What Omni is](#1-what-omni-is)
2. [Decide what kind of PC this is](#2-decide-what-kind-of-pc-this-is)
3. [Install prerequisites](#3-install-prerequisites)
4. [Get the Omni source onto the PC](#4-get-the-omni-source-onto-the-pc)
5. [Download scrcpy-server.jar](#5-download-scrcpy-serverjar)
6. [First-time agent setup](#6-first-time-agent-setup)
7. [First-time local app setup](#7-first-time-local-app-setup)
8. [Configure the agent for this site](#8-configure-the-agent-for-this-site)
9. [Phone setup](#9-phone-setup)
10. [Running everything — local mode](#10-running-everything--local-mode)
11. [Running everything — remote mode](#11-running-everything--remote-mode)
12. [Using the app](#12-using-the-app)
13. [Troubleshooting](#13-troubleshooting)
14. [Reference](#14-reference)

---

## 1. What Omni is

Omni is a desktop tool that lets the testing team control Android test phones from their office PC — even when the phones are physically at a remote site (London, Singapore, etc.).

It replaces the old workflow of "RDP into the remote PC and click around in Wizer" with a single local app that:
- Shows every connected phone live in a grid
- Lets you tap / swipe / type via mouse
- Fires actions (flight mode, mobile data, calls) **in parallel across every selected device on every connected site, with one click**

There are two pieces:
- **Agent** — a small Python service that runs on the PC where the phones are tethered over USB
- **Local app** — an Electron desktop application you open on your office PC

The local app talks to one or more agents over the network (WebSocket for control, WebRTC for video). "Local mode" just means the agent is running on the same PC as the local app.

---

## 2. Decide what kind of PC this is

Before installing anything, decide which role this PC is going to play:

| Role | Description | What to install |
|---|---|---|
| **Agent PC** | Sits at a remote site. Has Android test phones plugged in via USB. Runs `omni-agent` and waits for the local app to connect. | Section 3 → 6 → 8 → 9 → 11 |
| **Local PC** | Your office machine. Runs the Electron UI. Connects out to one or more agent PCs. | Section 3 → 7 → 11 |
| **Both** (single-PC local mode) | One PC plays both roles. Used for development, demos, or controlling phones plugged into your own laptop. | All sections, finish at section 10 |

You can come back here later — every section labels which role(s) it applies to.

---

## 3. Install prerequisites

This section covers software you need before doing anything else. Skip the items you already have installed; verify with the `--version` commands shown.

### 3.1 Python 3.11 or newer *(Agent PC only)*

Check first — open `cmd` and type:

```
python --version
```

If you see `Python 3.11.x` or higher, skip ahead.

If you get a "command not found" error, or a version below 3.11:

1. Open https://www.python.org/downloads/
2. Download the latest Python 3.x installer for Windows
3. Run the installer
4. **CRITICAL:** On the very first installer screen, tick the box at the bottom: **"Add python.exe to PATH"**. If you miss this, nothing else in this manual will work.
5. Click **Install Now**
6. Close and reopen `cmd` (PATH changes don't apply to already-open windows)
7. Verify: `python --version`

> **Watch out:** Some PCs have a stub `python.exe` that opens the Microsoft Store. If `python --version` opens the Store, you need to install real Python from python.org and remove the stub. Settings → Apps → Installed apps → search "App execution aliases" → turn off the Python ones.

### 3.2 Node.js 20 LTS or newer *(Local PC only)*

Check:

```
node --version
npm --version
```

Need v20.x or higher for `node`, and any recent npm.

If not installed:

1. Open https://nodejs.org/
2. Download the **LTS** version (left-hand button)
3. Run the installer — accept defaults
4. Close and reopen `cmd`
5. Verify both commands above

### 3.3 Android Platform Tools (`adb`) *(Agent PC only)*

Check:

```
adb version
```

Should print `Android Debug Bridge version 1.0.x...`.

If not installed:

1. Open https://developer.android.com/tools/releases/platform-tools
2. Click **Download SDK Platform-Tools for Windows**
3. Accept the license, download the zip
4. Unzip to a permanent location — recommended: `C:\platform-tools\`
   (Do NOT use a temp folder — adb has to stay there forever, not just at install time.)
5. Add that folder to PATH:
   - Press Windows key, type `environment variables`, open **Edit the system environment variables**
   - Click **Environment Variables...** button
   - In the **User variables** list (top panel), find **Path**, double-click
   - Click **New**, paste `C:\platform-tools` (no trailing backslash)
   - OK out of every dialog
6. Close and reopen `cmd`
7. Verify: `adb version`

> **Watch out:** If you have Android Studio installed, it ships its own copy of `adb` inside `%LOCALAPPDATA%\Android\Sdk\platform-tools\`. Using that one is fine — just add THAT path to PATH instead of downloading a second copy.

### 3.4 USB drivers for your phone *(Agent PC only)*

Required only for some phone vendors on Windows. Generic phones often work without anything extra.

To test: plug in your phone (with USB debugging enabled — see section 9), then run:

```
adb devices
```

If you see your device serial listed as `device`, drivers are fine — skip this.

If you see nothing, or `???? no permissions`, install the OEM driver:
- **Samsung:** Install Samsung USB Driver from https://developer.samsung.com/android-usb-driver
- **Xiaomi/Redmi:** https://c.mi.com/oc/miuidownload/detail?guide=2
- **Google Pixel:** Usually works without extra drivers
- **Generic / others:** Try Google's universal driver: https://developer.android.com/studio/run/win-usb

After installing the driver, unplug and replug the phone, then re-test `adb devices`.

---

## 4. Get the Omni source onto the PC

If you're reading this file on the same PC, you can skip this — Omni is already there.

If this is a fresh PC, copy the entire `Omni` folder to it. We'll use `C:\Projects\Omni\` throughout this manual. You can use a different path if you prefer — just substitute it everywhere we mention `C:\Projects\Omni`.

When copying is done, verify in `cmd`:

```
dir C:\Projects\Omni
```

Should list at least: `agent`, `local`, `docs`, `start.bat`, `README.md`, `PREREQUISITES.txt`, `USER_MANUAL.md`.

---

## 5. Download scrcpy-server.jar

*(Agent PC only — needed for video streaming)*

Phone control works without this, but the video tiles will stay blank. Strongly recommended.

1. Open https://github.com/Genymobile/scrcpy/releases/tag/v2.4
2. Scroll down to the **Assets** section of that release
3. **Right-click** the link named exactly **`scrcpy-server-v2.4`** (no file extension) → **Save link as...**
4. In the save dialog:
   - Change **Save as type** dropdown to **All files**
   - Type the filename as: `scrcpy-server.jar` (including the `.jar` extension)
   - Save to any temp location, e.g. your Downloads folder
5. Move the file to: `C:\Projects\Omni\agent\vendor\scrcpy-server.jar`

Verify with:

```
dir C:\Projects\Omni\agent\vendor\scrcpy-server.jar
```

Should print one line, file size around 69 KB.

> **Watch out — common mistakes here:**
>
> 1. **Don't double-click the downloaded file.** A `.jar` is technically a zip archive, and Windows Explorer will unpack it into a folder. If that happens, the original file disappears. Re-download.
>
> 2. **Don't download the desktop scrcpy zip.** The release page has zips like `scrcpy-win64-v2.4.zip` — those are the desktop client, not the server jar. You specifically want the single file named `scrcpy-server-v2.4` (no extension).
>
> 3. **Check the real filename.** Windows hides known extensions by default, so a file that displays as `scrcpy-server.jar` might actually be `scrcpy-server.jar.zip`. Turn on extensions: Explorer → View → Show → File name extensions. The real name must be exactly `scrcpy-server.jar`.

---

## 6. First-time agent setup

*(Agent PC only — single-PC local mode also needs this)*

The agent is a Python service. It needs its own isolated Python environment (a "virtual environment" / venv) so its dependencies don't interfere with anything else on the PC.

Open `cmd` and run:

```
cd C:\Projects\Omni\agent
run.bat
```

The first time, this will:
1. Create a virtual environment in `agent\.venv\`
2. Install all required Python packages (FastAPI, aiortc, PyAV, etc.) — ~2 minutes
3. Start the agent on port 8765

You'll see a lot of pip output, then eventually:

```
INFO:     Uvicorn running on http://0.0.0.0:8765 (Press CTRL+C to quit)
```

That means it worked. **Press Ctrl+C** to stop it for now — we just wanted to confirm the setup completed.

> **Watch out:** If you see `pip install failed` with `WinError 32 ... The process cannot access the file because it is being used by another process: omni-agent.exe`, it means another `omni-agent` process is holding the file. Run:
> ```
> taskkill /F /IM omni-agent.exe
> ```
> Then `run.bat` again.

Verify the package is properly installed:

```
.venv\Scripts\activate.bat
python -c "import omni_agent; print(omni_agent.__version__)"
```

Should print `0.1.0`.

If it instead prints `ModuleNotFoundError: No module named 'omni_agent'`, the install was incomplete. Run:
```
pip install -e .
```
And re-verify.

---

## 7. First-time local app setup

*(Local PC only — single-PC local mode also needs this)*

The local app is an Electron desktop application. It needs Node.js packages installed once.

In `cmd`:

```
cd C:\Projects\Omni\local
run.bat
```

First time:
1. Runs `npm install` — pulls down all UI dependencies (~1 minute)
2. Starts Vite (development server)
3. Launches Electron

After a few seconds, the Omni window appears.

> **Watch out:** First launch downloads ~200 MB of npm packages. Make sure you have network access. If `npm install` fails, check that `node` is on PATH (`node --version` should work).

If the window opens — great, the setup is done. Close it (and the cmd window) for now; we'll come back when everything's configured.

---

## 8. Configure the agent for this site

*(Agent PC only)*

Each agent PC needs a name (`node_id`) and a shared secret token. This is what the local app shows you when you connect, and what authenticates you.

1. Navigate to `C:\Projects\Omni\agent\`
2. Find the file `config.example.json`
3. **Copy** it (don't move) and rename the copy to `config.json`
4. Open `config.json` in any text editor (Notepad is fine)
5. Edit the values:
   ```json
   {
     "node_id": "london-01",
     "host": "0.0.0.0",
     "port": 8765,
     "token": "pick-a-strong-shared-secret-here"
   }
   ```
   - `node_id`: short, descriptive name for this PC. Shown in the UI.
   - `host`: leave as `0.0.0.0` to accept connections from other PCs on the network, or `127.0.0.1` to only allow this PC itself.
   - `port`: leave at `8765` unless you have a reason to change.
   - `token`: any string. The local app needs to know this same value.
6. Save and close the file.

The agent auto-loads this file every time it starts.

> **Watch out:**
>
> - **Use a real token in production.** A blank token means anyone on the network can control the phones. Even for testing inside a LAN, set something — copy a random GUID if you don't care what.
> - **`config.json` is in `.gitignore`.** It will never be committed to the repo. Each PC has its own copy.
> - **The example file (`config.example.json`) is the template** — don't delete it. New deployments copy from it.

### 8.1 Open the firewall port

If the local app will connect from a different PC, Windows Firewall needs to let port 8765 through:

```
netsh advfirewall firewall add rule name="Omni agent" dir=in action=allow protocol=TCP localport=8765
```

(Run as administrator. For local-mode-only, you can skip this.)

---

## 9. Phone setup

*(Agent PC only — needs doing once per phone)*

Every Android phone needs to be put in developer mode and have USB debugging turned on. This is independent of Omni — it's just standard Android.

### 9.1 Enable Developer Options

1. On the phone: **Settings → About phone**
2. Find **Build number** (sometimes under "Software information")
3. **Tap it 7 times** in a row, quickly. After tap 3 it'll start counting down ("You are now N steps from being a developer"). After tap 7: "You are now a developer!"

### 9.2 Enable USB debugging

1. **Settings → System → Developer options** (now visible after step 9.1)
2. Scroll to **USB debugging**
3. Toggle it **on**, confirm the warning

### 9.3 Authorize the PC

1. Plug the phone into the agent PC with a **data** USB cable (charge-only cables are common — they won't work)
2. On the phone, a popup appears: **"Allow USB debugging? The computer's RSA key fingerprint is: ..."**
3. Tick **"Always allow from this computer"**
4. Tap **Allow**

### 9.4 Verify

In `cmd` on the agent PC:

```
adb devices
```

Expected:
```
List of devices attached
RZCY625ZGJM      device
```

The serial will vary; what matters is the second column says `device` (not `unauthorized`, `offline`, or empty).

> **Watch out:**
>
> - **`unauthorized`** → the Allow prompt either didn't appear or you missed it. Unplug, replug, and tap Allow when it appears. If the prompt doesn't show, try `adb kill-server` then `adb devices`.
> - **`offline`** → cable problem usually. Try another USB cable. Charge-only cables are the #1 cause.
> - **Empty list** → driver problem (see section 3.4) or USB debugging not actually on (re-check 9.2).

---

## 10. Running everything — local mode

This section is for the case where the agent and local app are on the **same PC** — usually for development or running phones on your own laptop.

### 10.1 Launch

```
cd C:\Projects\Omni
start.bat
```

Two cmd windows open:

| Window title | What it runs |
|---|---|
| **Omni agent** | `agent\run.bat` → `omni-agent` on port 8765 |
| **Omni local** | `local\run.bat` → Vite + Electron |

Wait until:
- The Omni agent window prints `Uvicorn running on http://0.0.0.0:8765`
- The Omni window (Electron) appears

### 10.2 Connect

Inside the Omni window:
1. Make sure the header toggle is on **Remote** (yes — even for local mode, because `start.bat` runs an external agent which is treated as a regular node)
2. Click the **Add node** button (top right)
3. Fill in the form:
   - **Label**: `Local` (or anything you want)
   - **WebSocket URL**: `ws://127.0.0.1:8765/ws`
   - **Token**: whatever you set in `config.json` (blank if you left it blank)
4. Click **Add**

The node card appears in the left sidebar with a green dot, and your phone shows up under it.

### 10.3 Why not use the "Local" toggle?

The **Local** toggle in the header is designed for a *different* setup: it tries to automatically spawn an embedded agent on port 8766. That's useful if you don't want to manage a separate window, but it conflicts with the `start.bat` flow (since `start.bat` already launched an agent on 8765). Pick one approach.

> **Watch out:** Don't run both. If `start.bat` already launched the standalone agent and you also flip the **Local** toggle, you'll have two agents running on different ports — harmless but confusing.

Skip to section 12 to learn how to use the app.

---

## 11. Running everything — remote mode

This is the real production setup: agent on a remote PC, local app on your office PC.

### 11.1 On the agent PC

```
cd C:\Projects\Omni\agent
run.bat
```

Wait for `Uvicorn running on http://0.0.0.0:8765`. Leave this window open — closing it stops the agent.

Find this PC's hostname or IP for the local PC to connect to:
```
hostname
ipconfig
```

`hostname` gives the network name (e.g. `london-pc-01`). `ipconfig` shows IP addresses (look for IPv4 Address under your active adapter, e.g. `192.168.1.42`). Either works in the URL — pick whichever your local PC can reach.

### 11.2 On the local PC

```
cd C:\Projects\Omni\local
run.bat
```

The Omni window opens.

1. Click **Add node**
2. Fill in:
   - **Label**: `London` (or whatever fits — Singapore, Lab A, etc.)
   - **WebSocket URL**: `ws://<agent-hostname-or-ip>:8765/ws`
     - Examples: `ws://london-pc-01:8765/ws` or `ws://192.168.1.42:8765/ws`
     - Use `wss://` if your agent has TLS configured (advanced — not covered here)
   - **Token**: the exact value you set in the agent's `config.json`
3. Click **Add**

> **Watch out:**
>
> - **URL must include `/ws` at the end** and start with `ws://` (not `http://`).
> - **Wrong token = node card shows "socket error"** and never connects. Check both ends match exactly (no leading/trailing spaces).
> - **Connection refused** → either the agent isn't running, the port is wrong, or Windows Firewall on the agent PC is blocking it. See section 8.1.
> - **Can ping the PC but can't connect** → corporate firewall, VPN, or VLAN segmentation. Network/IT problem, not an Omni problem.

### 11.3 Adding multiple sites

Repeat 11.2 for each remote site. All connected nodes show in the sidebar simultaneously. Actions you fire from the bottom bar dispatch to every **selected** device across **every** connected node.

---

## 12. Using the app

### 12.1 The layout

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Omni  [Remote|Local toggle]                  [refresh][Add node]         │  ← Header
├────────────┬──────────────────────────────────────────────┬──────────────┤
│ NODES      │                                              │  ACTIVITY    │
│  ● London  │              Live device tiles               │              │
│    ☐ test  │              (one per selected device)       │  Per-action  │
│    ☐ supp  │                                              │  results     │
│  ● Singapore│                                             │  per device  │
│    ☐ test  │                                              │              │
│    ☐ supp  │                                              │              │
├────────────┴──────────────────────────────────────────────┴──────────────┤
│ [N devices selected] Radios  Telephony  Lock  ...                        │  ← Action bar
└──────────────────────────────────────────────────────────────────────────┘
```

### 12.2 Selecting devices

- Click the **checkbox** next to a device in the sidebar to select it. A tile appears in the center.
- Click the **row** (not the checkbox) to select AND focus it (focused tile has a blue glow).
- Multi-select works — tick boxes on several devices, even across different nodes.

The bottom bar shows **"N devices selected"** — every action fires on all of them.

### 12.3 Controlling a phone

Click anywhere on the live tile:
- **Single click** → tap at that point
- **Drag (mouse down → move → release)** → swipe in that direction

The agent translates this to ADB input events and sends them to the phone in real time.

### 12.4 The action bar

| Group | Buttons | What they do |
|---|---|---|
| **Radios** | Flight mode, Mobile data, Wi-Fi, Screen on, Screen off | Toggle the corresponding setting on every selected device, in parallel |
| **Telephony** | (phone number input) MO call, Accept, End | Place an outgoing call, accept an incoming call, end the current call |
| **Lock** | Unlock, Lock, Flight ON | Convenience macros |

### 12.5 Activity panel

The right sidebar shows every action you fired with per-device pass/fail results. Useful for verifying that an MO call actually went through on all 4 phones across 2 sites.

Click the **eraser** icon to clear the log. Click **›** to collapse the panel.

### 12.6 Refreshing devices

If you plug in a new phone after the app is already open:

- Click the **refresh** icon next to the **+** button in the header (refreshes all nodes), OR
- Click the **refresh** icon next to a specific node card in the sidebar

The agent also polls every 3 seconds in the background, so new phones eventually appear automatically — refresh just speeds it up.

### 12.7 Disconnecting / removing nodes

- The **power** icon next to a connected node disconnects it (you can reconnect later).
- The **trash** icon removes the node entirely.

Removed nodes are forgotten across app restarts; disconnected ones come back next launch.

---

## 13. Troubleshooting

### Cannot reach the agent at all

| What you see | What it usually means | Fix |
|---|---|---|
| "socket error" under a remote node | Agent not running, wrong port, firewall, or wrong token | Check agent window is running; verify URL/port; open the firewall port (section 8.1); verify token matches exactly |
| Node connects then immediately disconnects | Token mismatch | Re-check token in the local app vs `agent/config.json` |
| `omni-agent exited early with code 1` (Local mode) | The embedded agent failed to start | Check `agent\.venv\Scripts\omni-agent.exe` exists; run `pip install -e .` from `C:\Projects\Omni\agent` to reinstall |

### Devices don't show up

| What you see | What it usually means | Fix |
|---|---|---|
| Node connected, "No devices online" | ADB sees nothing | Run `adb devices` on agent PC; if empty, fix USB driver / cable / debugging (section 9) |
| Device shows as `unauthorized` in `adb devices` | First-time auth prompt missed | Unplug, replug; tap Allow on the phone |
| Device shows as `offline` | Bad cable, almost always | Try another USB cable |

### Video tile stays blank

| What you see | What it usually means | Fix |
|---|---|---|
| "Stream not started" | Device wasn't selected | Click the checkbox; selection triggers the stream |
| "scrcpy-server.jar not found at ..." (red text on node) | Section 5 not done | Download and place the jar (section 5) |
| "scrcpy-server never connected back" | Wrong jar version | Re-download the genuine v2.4 jar (right-click → Save link as) |
| "Waiting for first frame…" indefinitely | Decoder pipeline issue | Check agent window logs for `scrcpy decode: N chunks in, N frames out` |

### Actions don't reach the phone

| What you see | Fix |
|---|---|
| MO call: "permission denied" | On the phone: Settings → Apps → default Phone app → Permissions → grant Phone permission |
| Flight mode action succeeds but phone doesn't actually toggle | Android version < 7 needs root for airplane-mode. Check `adb shell getprop ro.build.version.release` |
| Some actions work, some don't | Check the Activity panel on the right — it shows the per-device error from the agent |

### App crashes / won't start

| What you see | Fix |
|---|---|
| `pip install failed... omni-agent.exe in use` | `taskkill /F /IM omni-agent.exe` then `pip install -e .` again |
| `ModuleNotFoundError: No module named 'omni_agent'` | Half-failed reinstall. From `C:\Projects\Omni\agent`: `.venv\Scripts\activate.bat` then `pip install -e .` |
| Electron window is black | Vite didn't start. Check the cmd window for errors. Try `Ctrl+R` in the Omni window to reload |
| `... was unexpected at this time` from `.bat` | Special characters inside cmd `if (...)` blocks. Pull the latest version of the `.bat` files from the repo |

### Layout issues

| What you see | Fix |
|---|---|
| Action bar cut off / requires scrolling | Resize the window taller; minimum recommended is 900px height |
| Video tile too small to see anything | Deselect other devices — fewer tiles = each one is larger |

---

## 14. Reference

### File layout

```
C:\Projects\Omni\
├── agent\                Python agent
│   ├── omni_agent\       Source modules
│   ├── vendor\
│   │   └── scrcpy-server.jar       (you placed this)
│   ├── .venv\            Auto-created Python venv
│   ├── config.json       (you created this from config.example.json)
│   ├── config.example.json
│   ├── pyproject.toml
│   ├── run.bat
│   └── README.md
├── local\                Electron desktop app
│   ├── electron\         Main process
│   ├── src\              React UI
│   ├── node_modules\     Auto-created by npm
│   ├── package.json
│   ├── run.bat
│   └── ...
├── docs\
│   └── protocol.md       Wire protocol spec
├── start.bat             Launches both agent + local app in separate windows
├── README.md             Project overview
├── PREREQUISITES.txt     Prereq checklist (concise version of section 3)
└── USER_MANUAL.md        This file
```

### Daily-use commands

| Want to... | Run |
|---|---|
| Start everything on this PC | `cd C:\Projects\Omni && start.bat` |
| Start just the agent | `cd C:\Projects\Omni\agent && run.bat` |
| Start just the local app | `cd C:\Projects\Omni\local && run.bat` |
| Stop everything | Close the cmd windows, or Ctrl+C in each |
| Restart after a crash | `taskkill /F /IM omni-agent.exe` then start again |
| Build production installer | `cd C:\Projects\Omni\local && run.bat package` |

### Config file precedence (agent)

CLI flag > `config.json` > built-in defaults > hostname fallback for `node_id`

So:
- `agent\run.bat --port 9000` → uses 9000 even if `config.json` says 8765
- No CLI flag, `config.json` has port 8765 → uses 8765
- Neither → uses 8765 (built-in default)

### Updating Omni

If you receive a new version of the source:

1. Stop everything: close cmd windows, `taskkill /F /IM omni-agent.exe`
2. Back up your `agent\config.json` (the new copy might overwrite it — check first)
3. Replace the files
4. On the agent PC: `cd agent && .venv\Scripts\activate.bat && pip install -e .` (in case dependencies changed)
5. On the local PC: `cd local && npm install` (same reason)
6. Launch normally

### Where to look when something is wrong

| Place | What to look for |
|---|---|
| Omni window sidebar | Per-node connection errors (red text under the URL) |
| Omni window Activity panel | Per-device action results (which devices passed/failed) |
| Omni window DevTools (auto-opens in dev mode) | Browser-side errors, WebRTC issues |
| **Omni agent** cmd window | Python stack traces, scrcpy decode counters, ADB errors |
| **Omni local** cmd window | Vite/Electron errors, `[1] [local-agent]` lines if using embedded mode |

### Getting help

Capture the following before asking for help:
1. The full output of the **Omni agent** cmd window
2. The full output of the **Omni local** cmd window
3. A screenshot of the Omni UI showing the error
4. The version of Windows (`winver`), Python (`python --version`), Node (`node --version`)

---

*Last updated: 2026-05-22*
