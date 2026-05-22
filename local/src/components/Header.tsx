import { Cpu, Globe, HardDrive, Plus, RefreshCw, Settings } from 'lucide-react';
import clsx from 'clsx';
import { useStore } from '../state/store';

export function Header() {
  const mode = useStore((s) => s.mode);
  const setMode = useStore((s) => s.setMode);
  const setShowConnect = useStore((s) => s.setShowConnectDialog);
  const setShowLocal = useStore((s) => s.setShowLocalSetup);
  const refreshAll = useStore((s) => s.refreshAll);
  const nodes = useStore((s) => s.nodes);
  const connected = Object.values(nodes).filter((n) => n.status === 'connected').length;
  const totalDevices = Object.values(nodes).reduce((sum, n) => sum + n.devices.length, 0);
  const anyConnected = connected > 0;

  return (
    <header className="titlebar-drag relative z-20 flex items-center justify-between h-12 px-4
                       bg-ink-900/80 border-b border-ink-700/60 backdrop-blur">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 titlebar-no-drag">
          <div className="w-7 h-7 rounded-md bg-gradient-to-br from-accent-500 to-accent-600
                          flex items-center justify-center shadow-glow">
            <Cpu className="w-4 h-4 text-white" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold tracking-wide">Omni</div>
            <div className="text-[10px] uppercase tracking-wider text-ink-400">Remote Device Console</div>
          </div>
        </div>
      </div>

      <div className="titlebar-no-drag flex items-center gap-2">
        <ModePill mode={mode} setMode={setMode} />
        <div className="hidden md:flex items-center gap-1 text-xs text-ink-300 px-3 py-1
                        rounded-md border border-ink-700 bg-ink-800/60">
          <span className="font-mono text-ink-200">{connected}</span>
          <span className="text-ink-400">nodes ·</span>
          <span className="font-mono text-ink-200">{totalDevices}</span>
          <span className="text-ink-400">devices</span>
        </div>
        <button
          className="btn"
          onClick={refreshAll}
          disabled={!anyConnected}
          title="Refresh devices on every connected node"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
        {mode === 'remote' ? (
          <button className="btn-primary" onClick={() => setShowConnect(true)}>
            <Plus className="w-3.5 h-3.5" />
            Add node
          </button>
        ) : (
          <button className="btn-ghost" onClick={() => setShowLocal(true)} title="Manual local-agent options">
            <Settings className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </header>
  );
}

function ModePill({ mode, setMode }: { mode: 'remote' | 'local'; setMode: (m: 'remote' | 'local') => void }) {
  return (
    <div className="flex items-center bg-ink-800/80 border border-ink-700 rounded-md p-0.5">
      <button
        className={clsx(
          'flex items-center gap-1.5 px-2.5 py-1 text-xs rounded transition-colors',
          mode === 'remote' ? 'bg-accent-500 text-white' : 'text-ink-300 hover:text-ink-100',
        )}
        onClick={() => setMode('remote')}
      >
        <Globe className="w-3 h-3" /> Remote
      </button>
      <button
        className={clsx(
          'flex items-center gap-1.5 px-2.5 py-1 text-xs rounded transition-colors',
          mode === 'local' ? 'bg-accent-500 text-white' : 'text-ink-300 hover:text-ink-100',
        )}
        onClick={() => setMode('local')}
      >
        <HardDrive className="w-3 h-3" /> Local
      </button>
    </div>
  );
}
