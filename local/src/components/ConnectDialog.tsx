import { useState } from 'react';
import { X } from 'lucide-react';
import { useStore } from '../state/store';
import type { NodeConfig } from '../types';

export function ConnectDialog() {
  const close = () => useStore.getState().setShowConnectDialog(false);
  const addNode = useStore((s) => s.addNode);
  const [label, setLabel] = useState('');
  const [url, setUrl] = useState('wss://');
  const [token, setToken] = useState('');
  const [autoConnect, setAutoConnect] = useState(true);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim() || !url.trim()) return;
    const cfg: NodeConfig = {
      id: `node-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      label: label.trim(),
      url: url.trim(),
      token: token.trim(),
      autoConnect,
      isLocal: false,
    };
    addNode(cfg);
    close();
  }

  return (
    <DialogShell title="Add remote node" onClose={close}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Label" hint="Display name — e.g. London, Singapore">
          <input className="input" autoFocus value={label} onChange={(e) => setLabel(e.target.value)} placeholder="London" />
        </Field>
        <Field label="WebSocket URL" hint="wss://host:port/ws">
          <input className="input font-mono" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="wss://london-node.lab:8765/ws" />
        </Field>
        <Field label="Token" hint="Shared bearer secret configured on the agent">
          <input className="input font-mono" type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="••••••••" />
        </Field>
        <label className="flex items-center gap-2 text-sm text-ink-300">
          <input type="checkbox" className="accent-accent-500" checked={autoConnect} onChange={(e) => setAutoConnect(e.target.checked)} />
          Connect immediately
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="submit" className="btn-primary">Add</button>
        </div>
      </form>
    </DialogShell>
  );
}

export function DialogShell({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="panel w-full max-w-md shadow-glow"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-ink-700/60">
          <h3 className="text-sm font-semibold">{title}</h3>
          <button className="p-1 hover:bg-ink-700/50 rounded text-ink-300" onClick={onClose}>
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs uppercase tracking-widest text-ink-400 mb-1">{label}</label>
      {children}
      {hint && <div className="text-[11px] text-ink-400 mt-1">{hint}</div>}
    </div>
  );
}
