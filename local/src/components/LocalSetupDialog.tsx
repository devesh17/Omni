import { useEffect, useState } from 'react';
import { CheckCircle2, HardDrive, Loader2 } from 'lucide-react';
import { useStore } from '../state/store';
import { DialogShell, Field } from './ConnectDialog';
import type { NodeConfig } from '../types';

declare global {
  interface Window {
    omni?: {
      localAgent: {
        start: (port: number) => Promise<{ ok: boolean; error?: string; alreadyRunning?: boolean }>;
        stop: () => Promise<{ ok: boolean }>;
        status: () => Promise<{ running: boolean }>;
      };
    };
  }
}

const LOCAL_PORT = 8766;

export function LocalSetupDialog() {
  const open = useStore((s) => s.showLocalSetup);
  const close = () => useStore.getState().setShowLocalSetup(false);
  const addNode = useStore((s) => s.addNode);
  const nodes = useStore((s) => s.nodes);
  const [busy, setBusy] = useState(false);
  const [agentRunning, setAgentRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !window.omni) return;
    window.omni.localAgent.status().then((s) => setAgentRunning(s.running));
  }, [open]);

  if (!open) return null;

  const hasLocalNode = Object.values(nodes).some((n) => n.config.isLocal);

  async function startAndAdd() {
    setBusy(true); setError(null);
    try {
      if (window.omni) {
        const res = await window.omni.localAgent.start(LOCAL_PORT);
        if (!res.ok) throw new Error(res.error || 'failed to start agent');
        setAgentRunning(true);
        // give uvicorn a moment to bind
        await new Promise((r) => setTimeout(r, 600));
      }
      if (!hasLocalNode) {
        const cfg: NodeConfig = {
          id: `local-${Date.now()}`,
          label: 'Local',
          url: `ws://127.0.0.1:${LOCAL_PORT}/ws`,
          token: '',
          autoConnect: true,
          isLocal: true,
        };
        addNode(cfg);
      }
      close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addExternal(url: string) {
    if (!hasLocalNode) {
      const cfg: NodeConfig = {
        id: `local-${Date.now()}`,
        label: 'Local',
        url,
        token: '',
        autoConnect: true,
        isLocal: true,
      };
      addNode(cfg);
    }
    close();
  }

  return (
    <DialogShell title="Local mode" onClose={close}>
      <div className="space-y-4">
        <div className="flex items-start gap-3 p-3 rounded-md bg-ink-800/60 border border-ink-700">
          <HardDrive className="w-5 h-5 text-accent-400 mt-0.5" />
          <div className="text-sm text-ink-200">
            Local mode connects to an agent running on this PC, so you can drive phones plugged into your laptop's USB — same UI, no network round-trip.
          </div>
        </div>

        <Field label="Option A — Embedded agent" hint="Spawns `omni-agent` from your PATH on port 8766 and connects.">
          <button className="btn-primary w-full justify-center" onClick={startAndAdd} disabled={busy}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : agentRunning ? <CheckCircle2 className="w-4 h-4" /> : <HardDrive className="w-4 h-4" />}
            {agentRunning ? 'Already running — connect' : 'Start local agent and connect'}
          </button>
        </Field>

        <div className="text-center text-xs text-ink-400">— or —</div>

        <Field label="Option B — Connect to running agent" hint="If you started omni-agent manually">
          <ManualConnectRow onConnect={addExternal} disabled={busy} />
        </Field>

        {error && <div className="text-sm text-danger">{error}</div>}
      </div>
    </DialogShell>
  );
}

function ManualConnectRow({ onConnect, disabled }: { onConnect: (url: string) => void; disabled: boolean }) {
  const [url, setUrl] = useState('ws://127.0.0.1:8765/ws');
  return (
    <div className="flex gap-2">
      <input className="input font-mono flex-1" value={url} onChange={(e) => setUrl(e.target.value)} />
      <button className="btn" disabled={disabled || !url.trim()} onClick={() => onConnect(url.trim())}>Connect</button>
    </div>
  );
}
