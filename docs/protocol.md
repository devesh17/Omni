# Omni wire protocol

Single WebSocket per node. JSON messages. Every message has `{type, id?, ...}`. Requests get a reply with matching `id`. Server-initiated messages have no `id`.

Transport: `wss://<host>:<port>/ws?token=<shared-secret>`. WebRTC signaling rides on the same socket.

## Client → Agent

| type | payload | reply |
|---|---|---|
| `hello` | `{clientVersion}` | `welcome` |
| `list_devices` | `{}` | `devices` |
| `action` | `{deviceIds: string[], action: Action, args?}` | `action_result` |
| `start_stream` | `{deviceId, maxBitrate?, maxSize?}` | `stream_started` then WebRTC offer flow |
| `stop_stream` | `{deviceId}` | `stream_stopped` |
| `input` | `{deviceId, event: InputEvent}` | (no reply, fire-and-forget) |
| `webrtc_answer` | `{deviceId, sdp}` | none |
| `webrtc_ice` | `{deviceId, candidate}` | none |
| `ping` | `{}` | `pong` |

## Agent → Client

| type | payload |
|---|---|
| `welcome` | `{agentVersion, nodeId, capabilities}` |
| `devices` | `{devices: Device[]}` (sent on request and on change) |
| `action_result` | `{id, deviceId, ok, error?, output?}` (one per device) |
| `stream_started` | `{deviceId}` |
| `stream_stopped` | `{deviceId}` |
| `webrtc_offer` | `{deviceId, sdp}` |
| `webrtc_ice` | `{deviceId, candidate}` |
| `device_event` | `{deviceId, event}` (call state changed, etc.) |
| `error` | `{id?, message}` |
| `pong` | `{}` |

## Types

```ts
type Device = {
  id: string;            // adb serial
  model: string;
  manufacturer: string;
  androidVersion: string;
  role: "test" | "support" | "unknown";
  screen: { width: number; height: number };
  online: boolean;
};

type Action =
  | "toggle_flight_mode"
  | "enable_flight_mode"
  | "disable_flight_mode"
  | "toggle_mobile_data"
  | "enable_mobile_data"
  | "disable_mobile_data"
  | "toggle_wifi"
  | "make_call"            // args: { number: string }
  | "make_mt_call"         // server picks the paired support device → calls test
  | "accept_call"
  | "end_call"
  | "reject_call"
  | "screen_on"
  | "screen_off"
  | "unlock"               // args: { pin?: string }
  | "key"                  // args: { keycode: string | number }
  | "shell";               // args: { cmd: string } — escape hatch, gated by capability

type InputEvent =
  | { kind: "tap"; x: number; y: number }
  | { kind: "swipe"; x1: number; y1: number; x2: number; y2: number; durationMs?: number }
  | { kind: "key"; keycode: string | number }
  | { kind: "text"; text: string };
```

## Coordinate space

Input coordinates are normalised to `[0, 1]` on both axes — agent scales to the device screen. Lets the local UI render tiles at any size without leaking device resolution to the client.

## Auth

Single shared bearer token in the connect query. Good enough for a closed lab network; bolt on mTLS later if leaving the LAN.

## Versioning

`welcome.agentVersion` is semver. Client refuses to talk to a major it doesn't know.
