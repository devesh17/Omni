import { app, BrowserWindow, ipcMain, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { spawn, ChildProcess } from 'node:child_process';

const isDev = !app.isPackaged;
let mainWindow: BrowserWindow | null = null;
let localAgent: ChildProcess | null = null;

/** Locate the omni-agent executable. Prefers the sibling agent's venv (which `run.bat`
 *  created), falls back to the system PATH. Returns null if neither exists. */
function resolveAgentBinary(): { cmd: string; useShell: boolean } | null {
  // ../agent/.venv/Scripts/omni-agent.exe relative to the repo root
  const repoRoot = path.resolve(__dirname, '..', '..');
  const winVenv = path.join(repoRoot, 'agent', '.venv', 'Scripts', 'omni-agent.exe');
  const nixVenv = path.join(repoRoot, 'agent', '.venv', 'bin', 'omni-agent');
  for (const p of [winVenv, nixVenv]) {
    if (fs.existsSync(p)) return { cmd: p, useShell: false };
  }
  // Fall back to PATH — works if user did `pip install -e .` globally.
  return { cmd: 'omni-agent', useShell: process.platform === 'win32' };
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 720,
    backgroundColor: '#0a0c10',
    titleBarStyle: 'hiddenInset',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  stopLocalAgent();
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// Local-mode agent: spin up the Python agent against 127.0.0.1 with no token.
ipcMain.handle('local-agent:start', async (_e, opts: { port: number }) => {
  if (localAgent) return { ok: true, alreadyRunning: true };
  const bin = resolveAgentBinary();
  if (!bin) return { ok: false, error: 'omni-agent not found. Run agent\\run.bat once to install it.' };
  try {
    const args = ['--host', '127.0.0.1', '--port', String(opts.port), '--node-id', 'local'];
    localAgent = spawn(bin.cmd, args, { stdio: 'pipe', shell: bin.useShell });

    // Surface the agent's output to the Electron console for debugging.
    localAgent.stdout?.on('data', (d) => console.log('[local-agent]', d.toString().trimEnd()));
    localAgent.stderr?.on('data', (d) => console.log('[local-agent]', d.toString().trimEnd()));

    // If the process dies immediately, surface that as a failure to the renderer.
    let earlyExitErr: string | null = null;
    const earlyExitHandler = (code: number | null) => {
      earlyExitErr = `omni-agent exited early with code ${code}`;
      localAgent = null;
    };
    localAgent.once('exit', earlyExitHandler);

    // Wait ~400ms; if the process is still alive, assume it's launching.
    await new Promise((r) => setTimeout(r, 400));
    if (earlyExitErr) return { ok: false, error: earlyExitErr };

    // Swap to a long-lived exit handler now that startup looks ok.
    localAgent?.off('exit', earlyExitHandler);
    localAgent?.on('exit', () => { localAgent = null; });
    return { ok: true, binary: bin.cmd };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
});

ipcMain.handle('local-agent:stop', async () => {
  stopLocalAgent();
  return { ok: true };
});

ipcMain.handle('local-agent:status', async () => {
  return { running: localAgent !== null };
});

function stopLocalAgent() {
  if (localAgent) {
    try { localAgent.kill(); } catch { /* */ }
    localAgent = null;
  }
}
