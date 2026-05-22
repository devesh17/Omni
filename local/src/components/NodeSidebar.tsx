import { useMemo, useState } from 'react';
import clsx from 'clsx';
import {
  AlertCircle, ChevronDown, ChevronRight, Loader2, Power, RefreshCcw, RefreshCw, Smartphone, Trash2, Wifi, WifiOff,
} from 'lucide-react';
import { dkey, useStore } from '../state/store';
import type { ConnectionStatus, Device, NodeState } from '../types';

export function NodeSidebar() {
  const nodes = useStore((s) => s.nodes);
  const mode = useStore((s) => s.mode);
  const refreshAll = useStore((s) => s.refreshAll);
  const [spinning, setSpinning] = useState(false);
  const ordered = useMemo(
    () => Object.values(nodes).filter((n) => (mode === 'local' ? n.config.isLocal : !n.config.isLocal)),
    [nodes, mode],
  );

  function triggerRefreshAll() {
    refreshAll();
    setSpinning(true);
    setTimeout(() => setSpinning(false), 700);
  }

  return (
    <aside className="w-72 flex-shrink-0 border-r border-ink-700/60 bg-ink-900/40 backdrop-blur
                      flex flex-col min-h-0">
      <div className="px-4 py-3 border-b border-ink-700/60 flex items-center justify-between">
        <span className="text-xs font-semibold tracking-widest uppercase text-ink-300">
          {mode === 'local' ? 'Local agent' : 'Nodes'}
        </span>
        <div className="flex items-center gap-2">
          <span className="text-xs text-ink-400">{ordered.length}</span>
          <button
            className="p-1 rounded hover:bg-ink-700/60 text-ink-400 hover:text-ink-100 disabled:opacity-40"
            title="Refresh devices on every connected node"
            onClick={triggerRefreshAll}
            disabled={ordered.length === 0}
          >
            <RefreshCw className={clsx('w-3.5 h-3.5', spinning && 'animate-spin')} />
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto scrollbar-thin p-2 space-y-2">
        {ordered.length === 0 ? <EmptyState mode={mode} /> : ordered.map((n) => <NodeCard key={n.config.id} node={n} />)}
      </div>
    </aside>
  );
}

function EmptyState({ mode }: { mode: 'remote' | 'local' }) {
  return (
    <div className="p-6 text-center text-sm text-ink-400">
      {mode === 'local'
        ? 'No local agent yet. Click "Local setup" to start one for phones plugged into this PC.'
        : 'No nodes configured. Click "Add node" to connect to a remote site.'}
    </div>
  );
}

function NodeCard({ node }: { node: NodeState }) {
  const [expanded, setExpanded] = useState(true);
  const connect = useStore((s) => s.connectNode);
  const disconnect = useStore((s) => s.disconnectNode);
  const remove = useStore((s) => s.removeNode);
  const refresh = useStore((s) => s.refreshNode);

  return (
    <div className="panel">
      <div className="flex items-center gap-1 px-2 py-2">
        <button
          className="p-1 hover:bg-ink-700/50 rounded text-ink-300"
          onClick={() => setExpanded((e) => !e)}
        >
          {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <StatusDot status={node.status} />
            <span className="font-medium text-sm truncate">{node.config.label}</span>
          </div>
          <div className="text-[11px] text-ink-400 truncate font-mono">{node.config.url}</div>
          {node.error && (
            <div className="flex items-center gap-1 text-[11px] text-danger mt-0.5">
              <AlertCircle className="w-3 h-3" /> {node.error}
            </div>
          )}
        </div>
        <NodeButtons
          status={node.status}
          onConnect={() => connect(node.config.id)}
          onDisconnect={() => disconnect(node.config.id)}
          onRefresh={() => refresh(node.config.id)}
          onRemove={() => remove(node.config.id)}
        />
      </div>
      {expanded && (
        <div className="border-t border-ink-700/60 px-2 py-1.5 space-y-1">
          {node.devices.length === 0 ? (
            <div className="px-2 py-3 text-xs text-ink-400 text-center">
              {node.status === 'connected' ? 'No devices online' : 'Not connected'}
            </div>
          ) : (
            node.devices.map((d) => <DeviceRow key={d.id} nodeId={node.config.id} device={d} />)
          )}
        </div>
      )}
    </div>
  );
}

function NodeButtons({ status, onConnect, onDisconnect, onRefresh, onRemove }: {
  status: ConnectionStatus;
  onConnect: () => void;
  onDisconnect: () => void;
  onRefresh: () => void;
  onRemove: () => void;
}) {
  const connected = status === 'connected';
  const busy = status === 'connecting' || status === 'reconnecting';
  const [spinning, setSpinning] = useState(false);
  function handleRefresh() {
    onRefresh();
    setSpinning(true);
    setTimeout(() => setSpinning(false), 700);
  }
  return (
    <div className="flex items-center gap-0.5">
      {connected && (
        <button
          className="p-1.5 hover:bg-ink-700/60 rounded text-ink-300 hover:text-accent-400"
          title="Refresh devices (pick up newly-plugged phones)"
          onClick={handleRefresh}
        >
          <RefreshCw className={clsx('w-3.5 h-3.5', spinning && 'animate-spin')} />
        </button>
      )}
      {busy ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin text-ink-300" />
      ) : connected ? (
        <button
          className="p-1.5 hover:bg-ink-700/60 rounded text-ink-300 hover:text-warning"
          title="Disconnect"
          onClick={onDisconnect}
        >
          <Power className="w-3.5 h-3.5" />
        </button>
      ) : (
        <button
          className="p-1.5 hover:bg-ink-700/60 rounded text-ink-300 hover:text-success"
          title="Connect"
          onClick={onConnect}
        >
          <RefreshCcw className="w-3.5 h-3.5" />
        </button>
      )}
      <button
        className="p-1.5 hover:bg-ink-700/60 rounded text-ink-400 hover:text-danger"
        title="Remove"
        onClick={onRemove}
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

function StatusDot({ status }: { status: ConnectionStatus }) {
  const color = {
    connected: 'bg-success shadow-[0_0_8px_rgba(62,207,142,0.5)]',
    connecting: 'bg-warning animate-pulse',
    reconnecting: 'bg-warning animate-pulse',
    idle: 'bg-ink-500',
    error: 'bg-danger',
    closed: 'bg-ink-500',
  }[status];
  return <span className={clsx('w-1.5 h-1.5 rounded-full flex-shrink-0', color)} />;
}

function DeviceRow({ nodeId, device }: { nodeId: string; device: Device }) {
  const key = dkey(nodeId, device.id);
  const selected = useStore((s) => s.selected.has(key));
  const toggle = useStore((s) => s.toggleSelection);
  const setFocused = useStore((s) => s.setFocused);

  return (
    <button
      className={clsx(
        'w-full flex items-center gap-2 px-2 py-1.5 rounded text-left text-xs',
        selected ? 'bg-accent-500/15 text-ink-100' : 'hover:bg-ink-700/50 text-ink-200',
      )}
      onClick={() => {
        toggle(key);
        if (!selected) setFocused(key);
      }}
    >
      <input
        type="checkbox"
        checked={selected}
        readOnly
        className="accent-accent-500 w-3 h-3"
      />
      <Smartphone className="w-3.5 h-3.5 text-ink-300" />
      <div className="flex-1 min-w-0">
        <div className="truncate">{device.model || device.id}</div>
        <div className="font-mono text-[10px] text-ink-400 truncate">{device.id}</div>
      </div>
      <RoleChip role={device.role} />
      {device.online ? (
        <Wifi className="w-3 h-3 text-success" />
      ) : (
        <WifiOff className="w-3 h-3 text-ink-500" />
      )}
    </button>
  );
}

function RoleChip({ role }: { role: 'test' | 'support' | 'unknown' }) {
  if (role === 'unknown') return null;
  return (
    <span className={clsx(
      'chip text-[10px] py-0',
      role === 'test'
        ? 'bg-accent-500/15 text-accent-400 border-accent-500/30'
        : 'bg-success/15 text-success border-success/30',
    )}>
      {role}
    </span>
  );
}
