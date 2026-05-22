// Shared wire types. Mirror of docs/protocol.md.

export type DeviceRole = 'test' | 'support' | 'unknown';

export interface Device {
  id: string;
  model: string;
  manufacturer: string;
  androidVersion: string;
  role: DeviceRole;
  screen: { width: number; height: number };
  online: boolean;
}

export type ActionName =
  | 'toggle_flight_mode'
  | 'enable_flight_mode'
  | 'disable_flight_mode'
  | 'toggle_mobile_data'
  | 'enable_mobile_data'
  | 'disable_mobile_data'
  | 'toggle_wifi'
  | 'make_call'
  | 'make_mt_call'
  | 'accept_call'
  | 'end_call'
  | 'reject_call'
  | 'screen_on'
  | 'screen_off'
  | 'unlock'
  | 'key'
  | 'shell';

export type InputEvent =
  | { kind: 'tap'; x: number; y: number }
  | { kind: 'swipe'; x1: number; y1: number; x2: number; y2: number; durationMs?: number }
  | { kind: 'key'; keycode: string | number }
  | { kind: 'text'; text: string };

// Outgoing
export type ClientMsg =
  | { type: 'hello'; clientVersion: string }
  | { type: 'ping'; id?: string }
  | { type: 'list_devices'; id?: string }
  | { type: 'action'; id?: string; deviceIds: string[]; action: ActionName; args?: Record<string, unknown> }
  | { type: 'input'; deviceId: string; event: InputEvent }
  | { type: 'start_stream'; id?: string; deviceId: string; maxBitrate?: number; maxSize?: number }
  | { type: 'stop_stream'; id?: string; deviceId: string }
  | { type: 'webrtc_answer'; deviceId: string; sdp: string }
  | { type: 'webrtc_ice'; deviceId: string; candidate: RTCIceCandidateInit };

// Incoming
export type AgentMsg =
  | { type: 'welcome'; agentVersion: string; nodeId: string; capabilities: string[] }
  | { type: 'devices'; devices: Device[] }
  | { type: 'action_result'; id?: string; deviceId: string; ok: boolean; output?: string; error?: string }
  | { type: 'stream_started'; deviceId: string }
  | { type: 'stream_stopped'; deviceId: string }
  | { type: 'webrtc_offer'; deviceId: string; sdp: string }
  | { type: 'webrtc_ice'; deviceId: string; candidate: RTCIceCandidateInit }
  | { type: 'device_event'; deviceId: string; event: Record<string, unknown> }
  | { type: 'error'; id?: string; message: string }
  | { type: 'pong'; id?: string };

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error' | 'closed';

export interface NodeConfig {
  id: string;        // local-only uuid
  label: string;     // user-facing name, e.g. "London"
  url: string;       // wss://host:port/ws  (token appended at connect time)
  token: string;
  autoConnect: boolean;
  isLocal?: boolean; // true for the local-mode embedded agent
}

export interface NodeState {
  config: NodeConfig;
  status: ConnectionStatus;
  agentVersion?: string;
  nodeId?: string;
  capabilities?: string[];
  devices: Device[];
  error?: string;
}
