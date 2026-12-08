export type InputMode = "keyboard" | "bluetooth";

export type CubeQuaternion = readonly [x: number, y: number, z: number, w: number];

export type BluetoothConnectionState =
  | "unsupported"
  | "idle"
  | "requesting-device"
  | "connecting"
  | "awaiting-mac"
  | "synchronizing"
  | "connected"
  | "disconnected"
  | "error";

export interface ConnectedInputDevice {
  protocol: "moyu-ai-v10";
  displayName: string;
  batteryLevel?: number;
}
