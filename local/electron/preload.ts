import { contextBridge, ipcRenderer } from 'electron';

const api = {
  localAgent: {
    start: (port: number) => ipcRenderer.invoke('local-agent:start', { port }),
    stop: () => ipcRenderer.invoke('local-agent:stop'),
    status: () => ipcRenderer.invoke('local-agent:status'),
  },
};

contextBridge.exposeInMainWorld('omni', api);

export type OmniBridge = typeof api;
