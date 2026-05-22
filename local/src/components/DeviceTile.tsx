import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Maximize2, MonitorOff, Smartphone, X } from 'lucide-react';
import { useStore, dkey, getNodeClient } from '../state/store';

interface Props {
  nodeId: string;
  deviceId: string;
  nodeLabel: string;
}

export function DeviceTile({ nodeId, deviceId, nodeLabel }: Props) {
  const k = dkey(nodeId, deviceId);
  const stream = useStore((s) => s.streams.get(k));
  const node = useStore((s) => s.nodes[nodeId]);
  const device = node?.devices.find((d) => d.id === deviceId);
  const toggle = useStore((s) => s.toggleSelection);
  const focused = useStore((s) => s.focusedDevice === k);
  const setFocused = useStore((s) => s.setFocused);

  const videoRef = useRef<HTMLVideoElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{ down: boolean; x0: number; y0: number; t0: number } | null>(null);
  const [hasFrame, setHasFrame] = useState(false);

  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.srcObject = stream ?? null;
    if (stream) {
      videoRef.current.play().catch(() => {});
      const onPlaying = () => setHasFrame(true);
      videoRef.current.addEventListener('playing', onPlaying);
      return () => videoRef.current?.removeEventListener('playing', onPlaying);
    } else {
      setHasFrame(false);
    }
  }, [stream]);

  // Normalised tap/swipe handler. Click = tap; drag = swipe.
  function handlePointerDown(e: React.PointerEvent) {
    if (!surfaceRef.current) return;
    surfaceRef.current.setPointerCapture(e.pointerId);
    const rect = surfaceRef.current.getBoundingClientRect();
    dragStateRef.current = {
      down: true,
      x0: (e.clientX - rect.left) / rect.width,
      y0: (e.clientY - rect.top) / rect.height,
      t0: performance.now(),
    };
  }
  function handlePointerUp(e: React.PointerEvent) {
    if (!surfaceRef.current || !dragStateRef.current?.down) return;
    const rect = surfaceRef.current.getBoundingClientRect();
    const x1 = (e.clientX - rect.left) / rect.width;
    const y1 = (e.clientY - rect.top) / rect.height;
    const { x0, y0, t0 } = dragStateRef.current;
    dragStateRef.current = null;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    const client = getNodeClient(nodeId);
    if (!client) return;
    if (dist < 0.02) {
      client.sendInput(deviceId, { kind: 'tap', x: x0, y: y0 });
    } else {
      const dur = Math.min(1000, Math.max(80, performance.now() - t0));
      client.sendInput(deviceId, { kind: 'swipe', x1: x0, y1: y0, x2: x1, y2: y1, durationMs: dur });
    }
  }

  // Aspect from device dims (default 9:19.5 fallback)
  const aspect = device ? device.screen.width / device.screen.height : 1080 / 2400;

  return (
    <div
      className={clsx(
        'panel overflow-hidden shadow-tile transition-all flex flex-col min-h-0',
        focused ? 'ring-1 ring-accent-500/60 shadow-glow' : 'hover:border-ink-600',
      )}
      onClick={() => setFocused(k)}
    >
      <div className="flex items-center justify-between px-3 py-2 border-b border-ink-700/60 flex-shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Smartphone className="w-3.5 h-3.5 text-ink-300 flex-shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-medium truncate">{device?.model || deviceId}</div>
            <div className="text-[10px] text-ink-400 truncate font-mono">{nodeLabel} · {deviceId}</div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {device?.role && device.role !== 'unknown' && (
            <span className={clsx(
              'chip text-[10px] py-0',
              device.role === 'test'
                ? 'bg-accent-500/15 text-accent-400 border-accent-500/30'
                : 'bg-success/15 text-success border-success/30',
            )}>
              {device.role}
            </span>
          )}
          <button
            className="p-1 hover:bg-ink-700/60 rounded text-ink-300"
            title="Detach"
            onClick={(e) => { e.stopPropagation(); toggle(k); }}
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>
      {/* Outer wrapper takes all remaining vertical space; inner box keeps the device
          aspect ratio and is sized to fit within the wrapper without overflow. */}
      <div className="flex-1 min-h-0 bg-black flex items-center justify-center p-1">
        <div
          ref={surfaceRef}
          className="relative bg-black overflow-hidden select-none touch-none"
          style={{
            aspectRatio: `${aspect}`,
            // Cap by whichever side hits first — keeps the whole phone visible.
            maxHeight: '100%',
            maxWidth: '100%',
            // Make the box take whichever dimension is constrained, the other follows aspect.
            height: '100%',
            width: 'auto',
          }}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => { dragStateRef.current = null; }}
        >
          <video
            ref={videoRef}
            className="absolute inset-0 w-full h-full object-contain bg-black"
            autoPlay
            playsInline
            muted
          />
          {!hasFrame && (
            <div className="absolute inset-0 flex items-center justify-center text-center text-ink-400 text-xs">
              <div className="flex flex-col items-center gap-2 px-4">
                {stream ? (
                  <>
                    <div className="w-2 h-2 rounded-full bg-warning animate-pulse" />
                    Waiting for first frame…
                  </>
                ) : (
                  <>
                    <MonitorOff className="w-5 h-5" />
                    Stream not started
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between px-3 py-1.5 text-[10px] text-ink-400 font-mono border-t border-ink-700/60 flex-shrink-0">
        <span>{device ? `${device.screen.width}×${device.screen.height}` : '—'}</span>
        <button className="hover:text-ink-200 flex items-center gap-1" onClick={(e) => { e.stopPropagation(); setFocused(k); }}>
          <Maximize2 className="w-3 h-3" /> focus
        </button>
      </div>
    </div>
  );
}
