import type {
  AgentMsg,
  ClientMsg,
  ConnectionStatus,
  Device,
  InputEvent,
  ActionName,
  NodeConfig,
} from '../types';

type Listener<T> = (v: T) => void;

interface ActionPromiseEntry {
  resolve: (results: Array<{ deviceId: string; ok: boolean; output?: string; error?: string }>) => void;
  expected: Set<string>;
  collected: Array<{ deviceId: string; ok: boolean; output?: string; error?: string }>;
  timer: ReturnType<typeof setTimeout>;
}

/** One connection to one Omni agent. Owns the WS, the per-device RTCPeerConnections, and
 *  the local state mirror. Emits events for state changes; the React layer subscribes. */
export class NodeClient {
  readonly config: NodeConfig;
  private ws: WebSocket | null = null;
  private status: ConnectionStatus = 'idle';
  private devices: Device[] = [];
  private agentVersion?: string;
  private nodeId?: string;
  private capabilities?: string[];
  private error?: string;

  private statusListeners = new Set<Listener<ConnectionStatus>>();
  private deviceListeners = new Set<Listener<Device[]>>();
  private welcomeListeners = new Set<Listener<{ agentVersion: string; nodeId: string; capabilities: string[] }>>();
  private streamListeners = new Set<Listener<{ deviceId: string; stream: MediaStream | null }>>();
  private errorListeners = new Set<Listener<string>>();

  private peerConnections = new Map<string, RTCPeerConnection>();
  private mediaStreams = new Map<string, MediaStream>();
  private pendingActions = new Map<string, ActionPromiseEntry>();

  private reconnectAttempts = 0;
  private shouldRun = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(config: NodeConfig) {
    this.config = config;
  }

  // -------- public API --------

  connect(): void {
    this.shouldRun = true;
    this.openSocket();
  }

  disconnect(): void {
    this.shouldRun = false;
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    for (const pc of this.peerConnections.values()) pc.close();
    this.peerConnections.clear();
    this.mediaStreams.clear();
    if (this.ws) { try { this.ws.close(); } catch {} }
    this.ws = null;
    this.setStatus('closed');
  }

  getStatus(): ConnectionStatus { return this.status; }
  getDevices(): Device[] { return this.devices; }
  getError(): string | undefined { return this.error; }
  getAgentVersion(): string | undefined { return this.agentVersion; }
  getNodeId(): string | undefined { return this.nodeId; }
  getMediaStream(deviceId: string): MediaStream | undefined { return this.mediaStreams.get(deviceId); }

  onStatus(cb: Listener<ConnectionStatus>): () => void { this.statusListeners.add(cb); return () => this.statusListeners.delete(cb); }
  onDevices(cb: Listener<Device[]>): () => void { this.deviceListeners.add(cb); return () => this.deviceListeners.delete(cb); }
  onWelcome(cb: Listener<{ agentVersion: string; nodeId: string; capabilities: string[] }>): () => void {
    this.welcomeListeners.add(cb); return () => this.welcomeListeners.delete(cb);
  }
  onStream(cb: Listener<{ deviceId: string; stream: MediaStream | null }>): () => void {
    this.streamListeners.add(cb); return () => this.streamListeners.delete(cb);
  }
  onError(cb: Listener<string>): () => void { this.errorListeners.add(cb); return () => this.errorListeners.delete(cb); }

  /** Fire an action across a list of devices. Resolves with one entry per device. */
  async runAction(
    deviceIds: string[],
    action: ActionName,
    args: Record<string, unknown> = {},
    timeoutMs = 15000,
  ): Promise<Array<{ deviceId: string; ok: boolean; output?: string; error?: string }>> {
    if (!this.ws || this.status !== 'connected' || deviceIds.length === 0) return [];
    const id = `act-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve) => {
      const entry: ActionPromiseEntry = {
        resolve,
        expected: new Set(deviceIds),
        collected: [],
        timer: setTimeout(() => {
          this.pendingActions.delete(id);
          // anything we didn't get back, mark as timed out
          const missing = [...entry.expected].filter((d) => !entry.collected.find((c) => c.deviceId === d));
          entry.resolve([
            ...entry.collected,
            ...missing.map((d) => ({ deviceId: d, ok: false, error: 'timed out' })),
          ]);
        }, timeoutMs),
      };
      this.pendingActions.set(id, entry);
      this.send({ type: 'action', id, deviceIds, action, args });
    });
  }

  sendInput(deviceId: string, event: InputEvent): void {
    if (!this.ws || this.status !== 'connected') return;
    this.send({ type: 'input', deviceId, event });
  }

  /** Ask the agent for a fresh device list. Agent polls in the background too, but a
   *  manual refresh is useful right after the user plugs in a new phone. */
  refreshDevices(): void {
    if (!this.ws || this.status !== 'connected') return;
    this.send({ type: 'list_devices' });
  }

  async startStream(deviceId: string): Promise<void> {
    if (this.peerConnections.has(deviceId)) return;
    this.send({ type: 'start_stream', deviceId });
  }

  async stopStream(deviceId: string): Promise<void> {
    const pc = this.peerConnections.get(deviceId);
    if (pc) { pc.close(); this.peerConnections.delete(deviceId); }
    this.mediaStreams.delete(deviceId);
    this.emitStream(deviceId, null);
    this.send({ type: 'stop_stream', deviceId });
  }

  // -------- internals --------

  private openSocket(): void {
    if (!this.shouldRun) return;
    this.setStatus(this.reconnectAttempts === 0 ? 'connecting' : 'reconnecting');
    const url = new URL(this.config.url);
    if (this.config.token) url.searchParams.set('token', this.config.token);

    let sock: WebSocket;
    try {
      sock = new WebSocket(url.toString());
    } catch (e) {
      this.error = (e as Error).message;
      this.setStatus('error');
      this.scheduleReconnect();
      return;
    }
    this.ws = sock;

    sock.onopen = () => {
      this.reconnectAttempts = 0;
      // Clear any stale error from a previous failed connect attempt.
      this.error = undefined;
      this.errorListeners.forEach((cb) => cb(''));
      this.send({ type: 'hello', clientVersion: '0.1.0' });
      this.send({ type: 'list_devices' });
      this.setStatus('connected');
    };
    sock.onmessage = (ev) => this.handleMessage(ev.data);
    sock.onerror = () => {
      this.error = 'socket error';
      this.errorListeners.forEach((cb) => cb('socket error'));
    };
    sock.onclose = () => {
      this.ws = null;
      for (const pc of this.peerConnections.values()) pc.close();
      this.peerConnections.clear();
      this.mediaStreams.clear();
      if (this.shouldRun) this.scheduleReconnect();
      else this.setStatus('closed');
    };
  }

  private scheduleReconnect(): void {
    if (!this.shouldRun) return;
    this.reconnectAttempts += 1;
    const delay = Math.min(30000, 500 * 2 ** Math.min(this.reconnectAttempts, 6));
    this.setStatus('reconnecting');
    this.reconnectTimer = setTimeout(() => this.openSocket(), delay);
  }

  private send(msg: ClientMsg): void {
    try { this.ws?.send(JSON.stringify(msg)); } catch {}
  }

  private async handleMessage(raw: string): Promise<void> {
    let msg: AgentMsg;
    try { msg = JSON.parse(raw); } catch { return; }
    switch (msg.type) {
      case 'welcome':
        this.agentVersion = msg.agentVersion;
        this.nodeId = msg.nodeId;
        this.capabilities = msg.capabilities;
        this.welcomeListeners.forEach((cb) => cb({ agentVersion: msg.agentVersion, nodeId: msg.nodeId, capabilities: msg.capabilities }));
        break;
      case 'devices':
        this.devices = msg.devices;
        this.deviceListeners.forEach((cb) => cb(msg.devices));
        break;
      case 'action_result':
        if (msg.id && this.pendingActions.has(msg.id)) {
          const entry = this.pendingActions.get(msg.id)!;
          entry.collected.push({ deviceId: msg.deviceId, ok: msg.ok, output: msg.output, error: msg.error });
          if (entry.collected.length >= entry.expected.size) {
            clearTimeout(entry.timer);
            this.pendingActions.delete(msg.id);
            entry.resolve(entry.collected);
          }
        }
        break;
      case 'webrtc_offer':
        await this.handleOffer(msg.deviceId, msg.sdp);
        break;
      case 'webrtc_ice':
        await this.peerConnections.get(msg.deviceId)?.addIceCandidate(msg.candidate).catch(() => {});
        break;
      case 'error':
        this.error = msg.message;
        this.errorListeners.forEach((cb) => cb(msg.message));
        break;
      default: break;
    }
  }

  private async handleOffer(deviceId: string, sdp: string): Promise<void> {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    this.peerConnections.set(deviceId, pc);

    const stream = new MediaStream();
    this.mediaStreams.set(deviceId, stream);

    pc.ontrack = (ev) => {
      stream.addTrack(ev.track);
      this.emitStream(deviceId, stream);
    };
    pc.onicecandidate = (ev) => {
      if (ev.candidate) this.send({ type: 'webrtc_ice', deviceId, candidate: ev.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.peerConnections.delete(deviceId);
        this.mediaStreams.delete(deviceId);
        this.emitStream(deviceId, null);
      }
    };

    await pc.setRemoteDescription({ type: 'offer', sdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    this.send({ type: 'webrtc_answer', deviceId, sdp: answer.sdp || '' });
  }

  private setStatus(s: ConnectionStatus): void {
    if (this.status === s) return;
    this.status = s;
    this.statusListeners.forEach((cb) => cb(s));
  }

  private emitStream(deviceId: string, stream: MediaStream | null): void {
    this.streamListeners.forEach((cb) => cb({ deviceId, stream }));
  }
}
