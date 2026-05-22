import { useEffect } from 'react';
import { useStore } from './state/store';
import { Header } from './components/Header';
import { NodeSidebar } from './components/NodeSidebar';
import { DeviceGrid } from './components/DeviceGrid';
import { ActionBar } from './components/ActionBar';
import { ConnectDialog } from './components/ConnectDialog';
import { LocalSetupDialog } from './components/LocalSetupDialog';
import { ActionLogPanel } from './components/ActionLogPanel';

export default function App() {
  const showConnectDialog = useStore((s) => s.showConnectDialog);

  // Persist nodes locally so the app survives reload.
  useEffect(() => {
    const raw = localStorage.getItem('omni.nodes.v1');
    if (raw) {
      try {
        const list = JSON.parse(raw) as Array<import('./types').NodeConfig>;
        list.forEach((cfg) => useStore.getState().addNode(cfg));
      } catch { /* ignore */ }
    }
  }, []);
  useEffect(() => {
    const unsub = useStore.subscribe((s) => {
      const list = Object.values(s.nodes).map((n) => n.config);
      localStorage.setItem('omni.nodes.v1', JSON.stringify(list));
    });
    return unsub;
  }, []);

  return (
    <div className="relative z-10 h-full flex flex-col">
      <Header />
      <div className="flex-1 flex min-h-0">
        <NodeSidebar />
        <main className="flex-1 flex flex-col min-w-0">
          <DeviceGrid />
          <ActionBar />
        </main>
        <ActionLogPanel />
      </div>
      {showConnectDialog && <ConnectDialog />}
      <LocalSetupDialog />
    </div>
  );
}
