import { useState } from 'react';
import { ChevronLeft, ChevronRight, Eraser, History } from 'lucide-react';
import clsx from 'clsx';
import { useStore } from '../state/store';

export function ActionLogPanel() {
  const [open, setOpen] = useState(true);
  const log = useStore((s) => s.actionLog);
  const clear = useStore((s) => s.clearActionLog);

  if (!open) {
    return (
      <button
        className="absolute right-3 top-16 z-10 panel px-2 py-1.5 flex items-center gap-1 text-xs hover:border-accent-500"
        onClick={() => setOpen(true)}
        title="Show action log"
      >
        <ChevronLeft className="w-3 h-3" /> <History className="w-3.5 h-3.5" />
      </button>
    );
  }

  return (
    <aside className="w-80 flex-shrink-0 border-l border-ink-700/60 bg-ink-900/40 backdrop-blur
                      flex flex-col min-h-0">
      <div className="px-3 py-2 border-b border-ink-700/60 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <History className="w-3.5 h-3.5 text-ink-300" />
          <span className="text-xs font-semibold tracking-widest uppercase text-ink-300">Activity</span>
        </div>
        <div className="flex items-center gap-1">
          <button className="p-1 hover:bg-ink-700/50 rounded text-ink-400" title="Clear" onClick={clear}>
            <Eraser className="w-3.5 h-3.5" />
          </button>
          <button className="p-1 hover:bg-ink-700/50 rounded text-ink-400" title="Hide" onClick={() => setOpen(false)}>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto scrollbar-thin p-2 space-y-2">
        {log.length === 0 ? (
          <div className="p-6 text-center text-xs text-ink-400">
            Actions fired from the bottom bar will appear here, with per-device results across every node.
          </div>
        ) : (
          log.map((entry) => <LogRow key={entry.id} entry={entry} />)
        )}
      </div>
    </aside>
  );
}

function LogRow({ entry }: { entry: ReturnType<typeof useStore.getState>['actionLog'][number] }) {
  const successCount = entry.results.filter((r) => r.ok).length;
  const failCount = entry.results.filter((r) => !r.ok).length;
  const pending = entry.results.length === 0;
  return (
    <div className="panel p-2 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-medium font-mono">{entry.action}</span>
        <span className="text-[10px] text-ink-400">{new Date(entry.ts).toLocaleTimeString()}</span>
      </div>
      {entry.args && Object.keys(entry.args).length > 0 && (
        <div className="text-[10px] text-ink-400 font-mono mt-0.5 truncate">
          {JSON.stringify(entry.args)}
        </div>
      )}
      <div className="mt-2 flex items-center gap-2 text-[10px]">
        {pending ? (
          <span className="chip bg-ink-800 border-ink-700 text-ink-300">pending</span>
        ) : (
          <>
            {successCount > 0 && <span className="chip bg-success/15 border-success/30 text-success">{successCount} ok</span>}
            {failCount > 0 && <span className="chip bg-danger/15 border-danger/30 text-danger">{failCount} fail</span>}
          </>
        )}
      </div>
      {entry.results.length > 0 && (
        <div className="mt-2 space-y-1">
          {entry.results.map((r, i) => (
            <div key={i} className={clsx(
              'flex items-center justify-between gap-2 px-2 py-1 rounded text-[10px] border',
              r.ok ? 'border-success/20 bg-success/5' : 'border-danger/20 bg-danger/5',
            )}>
              <div className="flex items-center gap-1 min-w-0">
                <span className="text-ink-300 truncate">{r.nodeLabel}</span>
                <span className="text-ink-500">·</span>
                <span className="font-mono text-ink-200 truncate">{r.deviceId.slice(0, 12)}</span>
              </div>
              {!r.ok && r.error && <span className="text-danger truncate" title={r.error}>{r.error}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

