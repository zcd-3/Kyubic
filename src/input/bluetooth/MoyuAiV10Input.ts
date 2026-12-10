import type { MoveInputEvent } from "../../types/moves";
import type {
  BluetoothConnectionState,
  ConnectedInputDevice,
  CubeQuaternion,
} from "../../types/input";
import type { MoveInputAdapter } from "../MoveInputAdapter";
import {
  createSafeRequest,
  MOYU_MAIN_SERVICE,
  MOYU_NOTIFY_CHARACTERISTIC,
  MOYU_WRITE_CHARACTERISTIC,
  MoyuAiV10Cipher,
  parseMoyuPacket,
  type MoyuMovePacket,
  type MoyuPacket,
} from "./moyuAiV10Protocol";
import {
  isMoyuAiV10Name,
  loadRememberedMoyuMac,
  rememberMoyuMac,
  validateMoyuMacAddress,
} from "./moyuAiV10Identity";
import { MoyuAiV10Clock } from "./moyuAiV10Clock";

export interface MoyuInputSnapshot {
  connectionState: BluetoothConnectionState;
  device: ConnectedInputDevice | null;
  selectedDeviceName: string | null;
  error: string | null;
  droppedPacketCount: number;
}

const HANDSHAKE_TIMEOUT_MS = 10_000;

export class MoyuAiV10Input implements MoveInputAdapter {
  private readonly moveListeners = new Set<
    (event: MoveInputEvent) => void
  >();
  private readonly stateListeners = new Set<
    (snapshot: MoyuInputSnapshot) => void
  >();
  private readonly orientationListeners = new Set<
    (orientation: CubeQuaternion, receivedAt: number) => void
  >();
  private latestOrientation: CubeQuaternion | null = null;
  private device: BluetoothDevice | null = null;
  private notifyCharacteristic: BluetoothRemoteGATTCharacteristic | null =
    null;
  private writeCharacteristic: BluetoothRemoteGATTCharacteristic | null =
    null;
  private cipher: MoyuAiV10Cipher | null = null;
  private lastCounter: number | null = null;
  private sequence = 0;
  private readonly clock = new MoyuAiV10Clock();
  private started = false;
  private initialStatusVerified = false;
  private connectionReject: ((error: Error) => void) | null = null;
  private snapshot: MoyuInputSnapshot = {
    connectionState:
      typeof navigator === "undefined" || !("bluetooth" in navigator)
        ? "unsupported"
        : "idle",
    device: null,
    selectedDeviceName: null,
    error: null,
    droppedPacketCount: 0,
  };

  private readonly handleDisconnect = (): void => {
    this.cleanupCharacteristics();
    this.device = null;
    this.cipher = null;
    this.lastCounter = null;
    this.clock.reset();
    this.update({
      connectionState: "disconnected",
      device: null,
      error: "蓝牙连接已断开，本次输入流已停止",
    });
  };

  private readonly handleNotification = (event: Event): void => {
    const characteristic =
      event.target as BluetoothRemoteGATTCharacteristic;
    if (!characteristic.value || !this.cipher) {
      return;
    }
    try {
      const encrypted = new Uint8Array(
        characteristic.value.buffer,
        characteristic.value.byteOffset,
        characteristic.value.byteLength,
      );
      const decrypted = this.cipher.decrypt(encrypted);
      const packet = parseMoyuPacket(decrypted);
      if (!this.isPlausiblePacket(packet)) {
        if (packet.type === "gyro") {
          return;
        }
        throw new Error("MAC 校验失败：无法解码魔方数据");
      }

      this.processPacket(packet, performance.now());
    } catch (error) {
      const connectionError =
        error instanceof Error ? error : new Error("蓝牙数据解码失败");
      if (
        ["connecting", "synchronizing"].includes(
          this.snapshot.connectionState,
        )
      ) {
        this.connectionReject?.(connectionError);
        return;
      }
      if (this.snapshot.connectionState === "connected") {
        this.update({
          connectionState: "error",
          device: null,
          error:
            error instanceof Error ? error.message : "蓝牙数据解码失败",
        });
        this.disconnect();
      }
    }
  };

  start(): void {
    this.started = true;
  }

  stop(): void {
    this.started = false;
  }

  subscribe(listener: (event: MoveInputEvent) => void): () => void {
    this.moveListeners.add(listener);
    return () => this.moveListeners.delete(listener);
  }

  subscribeOrientation(
    listener: (orientation: CubeQuaternion, receivedAt: number) => void,
  ): () => void {
    this.orientationListeners.add(listener);
    return () => this.orientationListeners.delete(listener);
  }

  getLatestOrientation(): CubeQuaternion | null {
    return this.latestOrientation;
  }

  subscribeState(
    listener: (snapshot: MoyuInputSnapshot) => void,
  ): () => void {
    this.stateListeners.add(listener);
    listener({ ...this.snapshot, device: this.snapshot.device && { ...this.snapshot.device } });
    return () => this.stateListeners.delete(listener);
  }

  getSnapshot(): MoyuInputSnapshot {
    return {
      ...this.snapshot,
      device: this.snapshot.device && { ...this.snapshot.device },
    };
  }

  resetSessionTiming(): void {
    this.clock.reset();
    this.sequence = 0;
  }

  async requestDevice(): Promise<{
    deviceName: string;
    rememberedMac: string | null;
  }> {
    if (!("bluetooth" in navigator)) {
      throw new Error("当前浏览器不支持 Web Bluetooth");
    }
    this.update({
      connectionState: "requesting-device",
      error: null,
      device: null,
    });
    try {
      const device = await navigator.bluetooth.requestDevice({
        filters: [{ namePrefix: "WCU_MY32" }],
        optionalServices: [MOYU_MAIN_SERVICE],
      });
      if (!isMoyuAiV10Name(device.name)) {
        throw new Error("所选设备不是 Moyu WeiLong V10 AI");
      }
      this.device = device;
      device.addEventListener(
        "gattserverdisconnected",
        this.handleDisconnect,
      );
      const name = device.name ?? "WCU_MY32";
      const rememberedMac = loadRememberedMoyuMac(
        device.id,
        undefined,
        name,
      );
      this.update({
        connectionState: "awaiting-mac",
        selectedDeviceName: name,
        error: null,
      });
      return { deviceName: name, rememberedMac };
    } catch (error) {
      this.update({
        connectionState: "idle",
        error:
          error instanceof Error ? error.message : "未能选择蓝牙设备",
      });
      throw error;
    }
  }

  async connect(
    macAddress: string,
    rememberOnSuccess = true,
  ): Promise<void> {
    if (!this.device?.gatt) {
      throw new Error("请先从系统窗口选择魔方");
    }
    const normalizedMac = validateMoyuMacAddress(
      macAddress,
      this.device.name ?? undefined,
    );
    this.cipher = new MoyuAiV10Cipher(normalizedMac);
    this.initialStatusVerified = false;
    this.latestOrientation = null;
    this.clock.reset();
    this.sequence = 0;
    this.update({ connectionState: "connecting", error: null });
    this.device.removeEventListener(
      "gattserverdisconnected",
      this.handleDisconnect,
    );
    this.device.addEventListener(
      "gattserverdisconnected",
      this.handleDisconnect,
    );

    try {
      const server = await this.device.gatt.connect();
      const service = await server.getPrimaryService(MOYU_MAIN_SERVICE);
      this.notifyCharacteristic = await service.getCharacteristic(
        MOYU_NOTIFY_CHARACTERISTIC,
      );
      this.writeCharacteristic = await service.getCharacteristic(
        MOYU_WRITE_CHARACTERISTIC,
      );
      this.notifyCharacteristic.addEventListener(
        "characteristicvaluechanged",
        this.handleNotification,
      );
      await this.notifyCharacteristic.startNotifications();

      this.update({
        connectionState: "synchronizing",
        error: null,
      });
      const statusPromise = this.waitForInitialStatus();
      void statusPromise.catch(() => undefined);
      await this.writeRequest(0xa1);
      await this.writeRequest(0xa3);
      await this.writeRequest(0xa4);
      await statusPromise;
      if (rememberOnSuccess) {
        rememberMoyuMac(
          this.device.id,
          normalizedMac,
          undefined,
          this.device.name,
        );
      }
      this.update({
        connectionState: "connected",
        device: {
          protocol: "moyu-ai-v10",
          displayName: this.device.name ?? "Moyu WeiLong V10 AI",
          batteryLevel: this.snapshot.device?.batteryLevel,
        },
        error: null,
      });
    } catch (error) {
      const connectionError =
        error instanceof Error ? error : new Error("蓝牙连接失败");
      this.connectionReject?.(connectionError);
      const message = connectionError.message;
      this.cleanupFailedConnection();
      this.update({
        connectionState: "error",
        device: null,
        error: message,
      });
      throw error;
    } finally {
      this.connectionReject = null;
    }
  }

  disconnect(): void {
    const device = this.device;
    this.cleanupCharacteristics();
    device?.removeEventListener(
      "gattserverdisconnected",
      this.handleDisconnect,
    );
    if (device?.gatt?.connected) {
      device.gatt.disconnect();
    }
    this.device = null;
    this.cipher = null;
    this.lastCounter = null;
    this.clock.reset();
    if (
      !["error", "disconnected"].includes(
        this.snapshot.connectionState,
      )
    ) {
      this.update({
        connectionState: "disconnected",
        device: null,
        error: null,
      });
    }
  }

  private update(patch: Partial<MoyuInputSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    const copy = this.getSnapshot();
    this.stateListeners.forEach((listener) => listener(copy));
  }

  private cleanupCharacteristics(): void {
    this.notifyCharacteristic?.removeEventListener(
      "characteristicvaluechanged",
      this.handleNotification,
    );
    this.notifyCharacteristic = null;
    this.writeCharacteristic = null;
    this.latestOrientation = null;
  }

  private cleanupFailedConnection(): void {
    const device = this.device;
    this.cleanupCharacteristics();
    device?.removeEventListener(
      "gattserverdisconnected",
      this.handleDisconnect,
    );
    if (device?.gatt?.connected) {
      device.gatt.disconnect();
    }
    this.cipher = null;
    this.lastCounter = null;
    this.clock.reset();
  }

  private waitForInitialStatus(): Promise<void> {
    if (this.initialStatusVerified) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      let timeout = 0;
      let stop = (): void => undefined;
      this.connectionReject = (error) => {
        this.connectionReject = null;
        globalThis.clearTimeout(timeout);
        stop();
        reject(error);
      };
      stop = this.subscribeState(() => {
        if (this.initialStatusVerified) {
          globalThis.clearTimeout(timeout);
          this.connectionReject = null;
          stop();
          resolve();
        }
      });
      timeout = globalThis.setTimeout(() => {
        this.connectionReject = null;
        stop();
        reject(new Error("读取魔方初始状态超时，请检查 MAC 地址"));
      }, HANDSHAKE_TIMEOUT_MS);
    });
  }

  private async writeRequest(opcode: 0xa1 | 0xa3 | 0xa4): Promise<void> {
    if (!this.writeCharacteristic || !this.cipher) {
      throw new Error("蓝牙写入通道尚未建立");
    }
    const request = createSafeRequest(this.cipher, opcode);
    const buffer = new ArrayBuffer(request.byteLength);
    new Uint8Array(buffer).set(request);
    if (this.writeCharacteristic.properties.writeWithoutResponse) {
      await this.writeCharacteristic.writeValueWithoutResponse(buffer);
    } else {
      await this.writeCharacteristic.writeValue(buffer);
    }
  }

  private isPlausiblePacket(packet: MoyuPacket): boolean {
    if (packet.type === "ignored") {
      return packet.opcode === 0xac;
    }
    if (packet.type === "gyro") {
      const norm = Math.sqrt(
        packet.quaternion.reduce(
          (sum, value) => sum + value * value,
          0,
        ),
      );
      return Number.isFinite(norm) && norm >= 0.7 && norm <= 1.3;
    }
    if (packet.type === "info") {
      return packet.model.startsWith("WCU_MY32");
    }
    if (packet.type === "status") {
      return (
        packet.facelets.length === 48 &&
        packet.facelets.every((value) => value >= 0 && value <= 5)
      );
    }
    if (packet.type === "move") {
      return (
        packet.moves.every(Boolean) &&
        packet.moveTimesMs.every((value) => value >= 0)
      );
    }
    return packet.level >= 0 && packet.level <= 100;
  }

  private processPacket(packet: MoyuPacket, receivedAt: number): void {
    if (packet.type === "gyro") {
      this.latestOrientation = packet.quaternion;
      if (this.started && this.snapshot.connectionState === "connected") {
        this.orientationListeners.forEach((listener) =>
          listener(packet.quaternion, receivedAt),
        );
      }
      return;
    }
    if (packet.type === "info") {
      this.lastCounter = packet.counter;
      return;
    }
    if (packet.type === "status") {
      this.lastCounter = packet.counter;
      this.initialStatusVerified = true;
      this.update({});
      return;
    }
    if (packet.type === "battery") {
      this.update({
        device: {
          protocol: "moyu-ai-v10",
          displayName:
            this.device?.name ?? "Moyu WeiLong V10 AI",
          batteryLevel: packet.level,
        },
      });
      return;
    }
    if (packet.type === "move") {
      if (this.snapshot.connectionState === "connected") {
        this.processMovePacket(packet, receivedAt);
      }
    }
  }

  private processMovePacket(
    packet: MoyuMovePacket,
    receivedAt: number,
  ): void {
    if (this.lastCounter === null) {
      this.lastCounter = packet.counter;
      return;
    }
    const moveCount = (packet.counter - this.lastCounter) & 0xff;
    if (moveCount === 0) {
      return;
    }
    if (moveCount > 5) {
      this.update({
        connectionState: "error",
        device: null,
        error: `蓝牙丢失 ${moveCount - 5} 个以上动作，记录已停止`,
        droppedPacketCount:
          this.snapshot.droppedPacketCount + (moveCount - 5),
      });
      this.disconnect();
      return;
    }

    const moves = packet.moves.slice(0, moveCount).reverse();
    const times = packet.moveTimesMs.slice(0, moveCount).reverse();
    const timings = this.clock.fitBatch(times, receivedAt);
    moves.forEach((move, index) => {
      const timing = timings[index];
      const event: MoveInputEvent = {
        move,
        receivedAt,
        effectiveAt: timing.effectiveAt,
        sourceTimestampMs: timing.sourceTimestampMs,
        sequence: ++this.sequence,
        source: "bluetooth",
      };
      if (this.started) {
        this.moveListeners.forEach((listener) => listener(event));
      }
    });
    this.lastCounter = packet.counter;
  }
}
