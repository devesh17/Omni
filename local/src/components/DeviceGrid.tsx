import { useMemo } from 'react';
import { Smartphone } from 'lucide-react';
import { useStore, parseKey } from '../state/store';
import { DeviceTile } from './DeviceTile';

export function DeviceGrid() {
  const selected = useStore((s) => s.selected);
  const nodes = useStore((s) => s.nodes);

  const tiles = useMemo(() => {
    const items: Array<{ nodeId: string; deviceId: string; nodeLabel: string }> = [];
    selected.forEach((k) => {
      const { nodeId, deviceId } = parseKey(k);
      const node = nodes[nodeId];
      if (!node) return;
      const dev = node.devices.find((d) => d.id === deviceId);
      if (!dev) return;
      items.push({ nodeId, deviceId, nodeLabel: node.config.label });
    });
    return items;
  }, [selected, nodes]);

  if (tiles.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="text-center max-w-md">
          <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-ink-800/80 flex items-center justify-center border border-ink-700">
            <Smartphone className="w-6 h-6 text-ink-400" />
          </div>
          <h2 className="text-base font-medium text-ink-200">No devices selected</h2>
          <p className="text-sm text-ink-400 mt-1">
            Pick devices from the sidebar to see them live here. Actions in the bottom bar fire on
            every selected device in parallel — across every node.
          </p>
        </div>
      </div>
    );
  }

  // Up to 4 columns; tiles fill the available height so the user never has to scroll
  // to reach the action bar.
  const cols = Math.min(tiles.length, 4);
  return (
    <div className="flex-1 min-h-0 overflow-hidden p-4">
      <div
        className="grid gap-4 h-full mx-auto"
        style={{
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          gridAutoRows: 'minmax(0, 1fr)',
        }}
      >
        {tiles.map((t) => (
          <DeviceTile key={`${t.nodeId}::${t.deviceId}`} nodeId={t.nodeId} deviceId={t.deviceId} nodeLabel={t.nodeLabel} />
        ))}
      </div>
    </div>
  );
}
