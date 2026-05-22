import { useState } from 'react';
import {
  Lock, Phone, PhoneCall, PhoneOff, Plane, Signal, SignalZero, Sun, SunDim, Unlock, Wifi,
} from 'lucide-react';
import clsx from 'clsx';
import { useStore } from '../state/store';
import type { ActionName } from '../types';

const PRIMARY: Array<{ name: ActionName; label: string; icon: React.ComponentType<{ className?: string }>; tone?: 'danger' | 'warning' | 'success' }> = [
  { name: 'toggle_flight_mode', label: 'Flight mode', icon: Plane, tone: 'warning' },
  { name: 'toggle_mobile_data', label: 'Mobile data', icon: Signal },
  { name: 'toggle_wifi', label: 'Wi-Fi', icon: Wifi },
  { name: 'screen_on', label: 'Screen on', icon: Sun },
  { name: 'screen_off', label: 'Screen off', icon: SunDim },
];

const TELEPHONY: Array<{ name: ActionName; label: string; icon: React.ComponentType<{ className?: string }>; tone?: 'success' | 'danger' }> = [
  { name: 'make_call', label: 'Call', icon: Phone },
  { name: 'accept_call', label: 'Accept', icon: PhoneCall, tone: 'success' },
  { name: 'end_call', label: 'End', icon: PhoneOff, tone: 'danger' },
];

export function ActionBar() {
  const selected = useStore((s) => s.selected);
  const runAction = useStore((s) => s.runAction);
  const [callTarget, setCallTarget] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const count = selected.size;

  async function fire(action: ActionName, args?: Record<string, unknown>) {
    if (count === 0) return;
    setBusy(action);
    try {
      await runAction(action, args);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex-shrink-0 border-t border-ink-700/60 bg-ink-900/70 backdrop-blur px-4 py-3">
      <div className="flex items-center gap-4 flex-wrap">
        <SelectionPill count={count} />
        <div className="h-6 w-px bg-ink-700/60" />
        <ActionGroup label="Radios">
          {PRIMARY.map((a) => (
            <ActionButton
              key={a.name}
              icon={a.icon}
              label={a.label}
              busy={busy === a.name}
              disabled={count === 0}
              onClick={() => fire(a.name)}
              tone={a.tone}
            />
          ))}
        </ActionGroup>

        <div className="h-6 w-px bg-ink-700/60" />
        <ActionGroup label="Telephony">
          <input
            className="input w-36"
            placeholder="+44 7000…"
            value={callTarget}
            onChange={(e) => setCallTarget(e.target.value)}
          />
          <ActionButton
            icon={Phone}
            label="MO call"
            busy={busy === 'make_call'}
            disabled={count === 0 || callTarget.trim().length === 0}
            onClick={() => fire('make_call', { number: callTarget.trim() })}
          />
          {TELEPHONY.slice(1).map((a) => (
            <ActionButton
              key={a.name}
              icon={a.icon}
              label={a.label}
              busy={busy === a.name}
              disabled={count === 0}
              onClick={() => fire(a.name)}
              tone={a.tone}
            />
          ))}
        </ActionGroup>

        <div className="h-6 w-px bg-ink-700/60" />
        <ActionGroup label="Lock">
          <ActionButton icon={Unlock} label="Unlock" busy={busy === 'unlock'} disabled={count === 0} onClick={() => fire('unlock')} />
          <ActionButton icon={Lock} label="Lock" busy={busy === 'screen_off'} disabled={count === 0} onClick={() => fire('screen_off')} />
          <ActionButton icon={SignalZero} label="Flight ON" disabled={count === 0} onClick={() => fire('enable_flight_mode')} />
        </ActionGroup>
      </div>
    </div>
  );
}

function SelectionPill({ count }: { count: number }) {
  return (
    <div className={clsx(
      'chip border text-xs',
      count > 0
        ? 'bg-accent-500/15 text-accent-400 border-accent-500/30'
        : 'bg-ink-800 text-ink-400 border-ink-700',
    )}>
      <span className="font-mono">{count}</span>
      <span>{count === 1 ? 'device selected' : 'devices selected'}</span>
    </div>
  );
}

function ActionGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[10px] uppercase tracking-widest text-ink-400">{label}</span>
      <div className="flex items-center gap-1.5 flex-wrap">{children}</div>
    </div>
  );
}

function ActionButton({
  icon: Icon, label, onClick, disabled, busy, tone,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  busy?: boolean;
  tone?: 'success' | 'danger' | 'warning';
}) {
  return (
    <button
      className={clsx(
        'btn',
        tone === 'success' && !disabled && 'bg-success/20 hover:bg-success/30 border-success/40 text-success',
        tone === 'danger' && !disabled && 'bg-danger/20 hover:bg-danger/30 border-danger/40 text-danger',
        tone === 'warning' && !disabled && 'bg-warning/15 hover:bg-warning/25 border-warning/30 text-warning',
        busy && 'opacity-70',
      )}
      onClick={onClick}
      disabled={disabled || busy}
    >
      <Icon className={clsx('w-3.5 h-3.5', busy && 'animate-pulse')} />
      {label}
    </button>
  );
}
