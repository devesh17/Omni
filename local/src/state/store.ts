import { create } from 'zustand';
import { NodeClient } from '../net/nodeClient';
import type { ActionName, Device, NodeConfig, NodeState } from '../types';

// Composite key for selection: `${nodeId}::${deviceId}`. We use the local config id
// (not the agent-reported nodeId) so selection survives nodes with the same name.
export type DeviceKey = string;
export const dkey = (nodeId: string, deviceId: string): DeviceKey => `${nodeId}::${deviceId}`;
export const parseKey = (k: DeviceKey): { nodeId: string; deviceId: string } => {
  const i = k.indexOf('::');
  return { nodeId: k.slice(0, i), deviceId: k.slice(i + 2) };
};

export type AppMode = 'remote' | 'local';

export interface ActionLogEntry {
  id: string;
  ts: number;
  action: ActionName;
  args?: Record<string, unknown>;
  results: Array<{ nodeId: string; nodeLabel: string; deviceId: string; ok: boolean; output?: string; error?: string }>;
}

interface StoreState {
  mode: AppMode;
  nodes: Record<string, NodeState>;
  selected: Set<DeviceKey>;
  focusedDevice: DeviceKey | null;     // tile expanded for input/streaming
  streams: Map<DeviceKey, MediaStream>;
  actionLog: ActionLogEntry[];
  showConnectDialog: boolean;
  showLocalSetup: boolean;
  // actions
  setMode: (m: AppMode) => void;
  addNode: (cfg: NodeConfig) => void;
  removeNode: (nodeId: string) => void;
  connectNode: (nodeId: string) => void;
  disconnectNode: (nodeId: string) => void;
  refreshNode: (nodeId: string) => void;
  refreshAll: () => void;
  ensureLocalAgent: () => Promise<{ ok: boolean; error?: string }>;
  toggleSelection: (k: DeviceKey) => void;
  setSelection: (keys: DeviceKey[]) => void;
  clearSelection: () => void;
  setFocused: (k: DeviceKey | null) => void;
  setShowConnectDialog: (v: boolean) => void;
  setShowLocalSetup: (v: boolean) => void;
  runAction: (action: ActionName, args?: Record<string, unknown>) => Promise<void>;
  clearActionLog: () => void;
}

// Client registry lives outside React — refs to live WS connections by node config id.
const clients = new Map<string, NodeClient>();

// Port for the embedded local-mode agent. Kept off 8765 (the default remote port) so a
// user running both at once doesn't collide.
const LOCAL_AGENT_PORT = 8766;

export const useStore = create<StoreState>((set, get) => ({
  mode: 'remote',
  nodes: {},
  selected: new Set<DeviceKey>(),
  focusedDevice: null,
  streams: new Map<DeviceKey, MediaStream>(),
  actionLog: [],
  showConnectDialog: false,
  showLocalSetup: false,

  setMode: (m) => {
    set({ mode: m });
    if (m === 'local') {
      // Auto-start the embedded agent on first switch — no extra clicks needed.
      get().ensureLocalAgent().catch(() => { /* surfaced via node status / error */ });
    }
  },

  ensureLocalAgent: async () => {
    const state = get();
    const hasLocalNode = Object.values(state.nodes).some((n) => n.config.isLocal);
    const bridge = (window as unknown as { omni?: {
      localAgent: {
        start: (port: number) => Promise<{ ok: boolean; error?: string }>;
        status: () => Promise<{ running: boolean }>;
      };
    } }).omni;

    if (bridge) {
      try {
        const status = await bridge.localAgent.status();
        if (!status.running) {
          const res = await bridge.localAgent.start(LOCAL_AGENT_PORT);
          if (!res.ok) {
            // Open the manual-setup dialog so the user gets a clear path forward.
            set({ showLocalSetup: true });
            return { ok: false, error: res.error || 'failed to start agent' };
          }
          // Give uvicorn a moment to bind before the WS tries to connect.
          await new Promise((r) => setTimeout(r, 700));
        }
      } catch (e) {
        set({ showLocalSetup: true });
        return { ok: false, error: (e as Error).message };
      }
    } else {
      // No Electron bridge (e.g. running Vite directly in a browser). Show the dialog.
      set({ showLocalSetup: true });
      return { ok: false, error: 'electron bridge unavailable' };
    }
    // Add the node entry if we don't have one yet; otherwise just (re)connect it.
    if (!hasLocalNode) {
      const cfg: NodeConfig = {
        id: `local-${Date.now()}`,
        label: 'Local',
        url: `ws://127.0.0.1:${LOCAL_AGENT_PORT}/ws`,
        token: '',
        autoConnect: true,
        isLocal: true,
      };
      get().addNode(cfg);
    } else {
      const localNode = Object.values(get().nodes).find((n) => n.config.isLocal);
      if (localNode && localNode.status !== 'connected') get().connectNode(localNode.config.id);
    }
    return { ok: true };
  },

  refreshNode: (nodeId) => {
    clients.get(nodeId)?.refreshDevices();
  },

  refreshAll: () => {
    clients.forEach((c) => c.refreshDevices());
  },

  addNode: (cfg) => {
    set((s) => ({
      nodes: { ...s.nodes, [cfg.id]: { config: cfg, status: 'idle', devices: [] } },
    }));
    if (cfg.autoConnect) get().connectNode(cfg.id);
  },

  removeNode: (nodeId) => {
    get().disconnectNode(nodeId);
    set((s) => {
      const next = { ...s.nodes };
      delete next[nodeId];
      const nextSel = new Set<DeviceKey>();
      s.selected.forEach((k) => { if (parseKey(k).nodeId !== nodeId) nextSel.add(k); });
      const nextStreams = new Map(s.streams);
      [...nextStreams.keys()].forEach((k) => { if (parseKey(k).nodeId === nodeId) nextStreams.delete(k); });
      return { nodes: next, selected: nextSel, streams: nextStreams };
    });
  },

  connectNode: (nodeId) => {
    const nodeState = get().nodes[nodeId];
    if (!nodeState) return;
    let client = clients.get(nodeId);
    if (!client) {
      client = new NodeClient(nodeState.config);
      clients.set(nodeId, client);

      client.onStatus((status) => {
        set((s) => ({ nodes: { ...s.nodes, [nodeId]: { ...s.nodes[nodeId], status } } }));
      });
      client.onDevices((devices) => {
        set((s) => ({ nodes: { ...s.nodes, [nodeId]: { ...s.nodes[nodeId], devices } } }));
      });
      client.onWelcome((w) => {
        set((s) => ({
          nodes: {
            ...s.nodes,
            [nodeId]: {
              ...s.nodes[nodeId],
              agentVersion: w.agentVersion,
              nodeId: w.nodeId,
              capabilities: w.capabilities,
            },
          },
        }));
      });
      client.onStream(({ deviceId, stream }) => {
        const k = dkey(nodeId, deviceId);
        set((s) => {
          const next = new Map(s.streams);
          if (stream) next.set(k, stream); else next.delete(k);
          return { streams: next };
        });
      });
      client.onError((err) => {
        set((s) => ({ nodes: { ...s.nodes, [nodeId]: { ...s.nodes[nodeId], error: err || undefined } } }));
      });
    }
    client.connect();
  },

  disconnectNode: (nodeId) => {
    const client = clients.get(nodeId);
    client?.disconnect();
  },

  toggleSelection: (k) => set((s) => {
    const next = new Set(s.selected);
    if (next.has(k)) next.delete(k); else next.add(k);
    return { selected: next };
  }),

  setSelection: (keys) => set({ selected: new Set(keys) }),
  clearSelection: () => set({ selected: new Set() }),
  setFocused: (k) => set({ focusedDevice: k }),

  setShowConnectDialog: (v) => set({ showConnectDialog: v }),
  setShowLocalSetup: (v) => set({ showLocalSetup: v }),

  runAction: async (action, args) => {
    const { selected, nodes } = get();
    // Group selected device keys by node so we can fire one action message per node
    // and let the agent dispatch in parallel device-side.
    const byNode = new Map<string, string[]>();
    for (const k of selected) {
      const { nodeId, deviceId } = parseKey(k);
      if (!byNode.has(nodeId)) byNode.set(nodeId, []);
      byNode.get(nodeId)!.push(deviceId);
    }

    const logId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const entry: ActionLogEntry = { id: logId, ts: Date.now(), action, args, results: [] };

    const promises: Promise<void>[] = [];
    for (const [nodeId, deviceIds] of byNode) {
      const client = clients.get(nodeId);
      if (!client) continue;
      const nodeLabel = nodes[nodeId]?.config.label ?? nodeId;
      promises.push(
        client.runAction(deviceIds, action, args).then((results) => {
          for (const r of results) entry.results.push({ nodeId, nodeLabel, ...r });
        }),
      );
    }
    // Insert empty entry immediately so the log shows the in-flight action.
    set((s) => ({ actionLog: [entry, ...s.actionLog].slice(0, 200) }));
    await Promise.all(promises);
    // Re-set to trigger re-render with collected results.
    set((s) => ({ actionLog: [{ ...entry }, ...s.actionLog.filter((e) => e.id !== logId)].slice(0, 200) }));
  },

  clearActionLog: () => set({ actionLog: [] }),
}));

// Helper for components — get the live client for a node (e.g. for sending input).
export function getNodeClient(nodeId: string): NodeClient | undefined {
  return clients.get(nodeId);
}

// Auto-start streams for selected devices, stop on deselect.
let lastSelectedSet = new Set<DeviceKey>();
useStore.subscribe((state) => {
  const cur = state.selected;
  // start newly selected
  cur.forEach((k) => {
    if (!lastSelectedSet.has(k)) {
      const { nodeId, deviceId } = parseKey(k);
      clients.get(nodeId)?.startStream(deviceId);
    }
  });
  // stop newly deselected
  lastSelectedSet.forEach((k) => {
    if (!cur.has(k)) {
      const { nodeId, deviceId } = parseKey(k);
      clients.get(nodeId)?.stopStream(deviceId);
    }
  });
  lastSelectedSet = new Set(cur);
});
