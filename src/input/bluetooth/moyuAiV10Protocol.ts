import aesjs from "aes-js";
import type { CubeQuaternion } from "../../types/input";
import { macToReversedSalt } from "./moyuAiV10Identity";

export const MOYU_MAIN_SERVICE =
  "0783b03e-7735-b5a0-1760-a305d2795cb0";
export const MOYU_NOTIFY_CHARACTERISTIC =
  "0783b03e-7735-b5a0-1760-a305d2795cb1";
export const MOYU_WRITE_CHARACTERISTIC =
  "0783b03e-7735-b5a0-1760-a305d2795cb2";

const ROOT_KEY = Uint8Array.from([
  0x15, 0x77, 0x3a, 0x5c, 0x67, 0x0e, 0x2d, 0x1f,
  0x17, 0x67, 0x2a, 0x13, 0x9b, 0x67, 0x52, 0x57,
]);
const ROOT_IV = Uint8Array.from([
  0x11, 0x23, 0x26, 0x25, 0x86, 0x2a, 0x2c, 0x3b,
  0x55, 0x06, 0x7f, 0x31, 0x7e, 0x67, 0x21, 0x57,
]);
const MOVE_TABLE = [
  "F",
  "F'",
  "B",
  "B'",
  "U",
  "U'",
  "D",
  "D'",
  "L",
  "L'",
  "R",
  "R'",
] as const;
const SAFE_REQUESTS = new Set([0xa1, 0xa3, 0xa4]);
const SOLVED_FACELETS =
  "000000001111111122222222333333334444444455555555";

export interface MoyuMovePacket {
  type: "move";
  counter: number;
  moves: string[];
  moveTimesMs: number[];
}

export interface MoyuStatusPacket {
  type: "status";
  counter: number;
  facelets: number[];
  solved: boolean;
}

export interface MoyuInfoPacket {
  type: "info";
  counter: number;
  model: string;
}

export interface MoyuBatteryPacket {
  type: "battery";
  level: number;
}

export type MoyuPacket =
  | MoyuMovePacket
  | MoyuStatusPacket
  | MoyuInfoPacket
  | MoyuBatteryPacket
  | {
      type: "gyro";
      quaternion: CubeQuaternion;
    }
  | { type: "ignored"; opcode: number };

function addSalt(source: Uint8Array, salt: Uint8Array): Uint8Array {
  const result = Uint8Array.from(source);
  for (let index = 0; index < salt.length; index += 1) {
    result[index] = (result[index] + salt[index]) % 0xff;
  }
  return result;
}

function readBits(
  bytes: Uint8Array,
  bitOffset: number,
  bitLength: number,
): number {
  let result = 0;
  for (let index = 0; index < bitLength; index += 1) {
    const absolute = bitOffset + index;
    const bit =
      (bytes[Math.floor(absolute / 8)] >> (7 - (absolute % 8))) & 1;
    result = (result << 1) | bit;
  }
  return result;
}

export class MoyuAiV10Cipher {
  private readonly key: Uint8Array;
  private readonly iv: Uint8Array;

  constructor(normalizedMac: string) {
    const salt = macToReversedSalt(normalizedMac);
    this.key = addSalt(ROOT_KEY, salt);
    this.iv = addSalt(ROOT_IV, salt);
  }

  encrypt(packet: Uint8Array): Uint8Array {
    if (packet.length !== 20) {
      throw new Error("Moyu 数据包必须为 20 字节");
    }
    const output = Uint8Array.from(packet);
    const first = new aesjs.ModeOfOperation.cbc(this.key, this.iv).encrypt(
      output.slice(0, 16),
    );
    output.set(first, 0);
    const last = new aesjs.ModeOfOperation.cbc(this.key, this.iv).encrypt(
      output.slice(4, 20),
    );
    output.set(last, 4);
    return output;
  }

  decrypt(packet: Uint8Array): Uint8Array {
    if (packet.length !== 20) {
      throw new Error("收到长度异常的 Moyu 数据包");
    }
    const output = Uint8Array.from(packet);
    const last = new aesjs.ModeOfOperation.cbc(this.key, this.iv).decrypt(
      output.slice(4, 20),
    );
    output.set(last, 4);
    const first = new aesjs.ModeOfOperation.cbc(this.key, this.iv).decrypt(
      output.slice(0, 16),
    );
    output.set(first, 0);
    return output;
  }
}

export function createSafeRequest(
  cipher: MoyuAiV10Cipher,
  opcode: 0xa1 | 0xa3 | 0xa4,
): Uint8Array {
  if (!SAFE_REQUESTS.has(opcode)) {
    throw new Error("拒绝发送未列入安全白名单的蓝牙指令");
  }
  const packet = new Uint8Array(20);
  packet[0] = opcode;
  return cipher.encrypt(packet);
}

export function parseMoyuPacket(bytes: Uint8Array): MoyuPacket {
  const opcode = bytes[0];
  if (opcode === 0xa1) {
    const model = new TextDecoder()
      .decode(bytes.slice(1, 9))
      .replace(/\0/g, "");
    return {
      type: "info",
      model,
      counter: readBits(bytes, 109, 8),
    };
  }
  if (opcode === 0xa3) {
    const facelets = Array.from({ length: 48 }, (_, index) =>
      readBits(bytes, 8 + index * 3, 3),
    );
    return {
      type: "status",
      counter: bytes[19],
      facelets,
      solved: facelets.join("") === SOLVED_FACELETS,
    };
  }
  if (opcode === 0xa4) {
    return {
      type: "battery",
      level: Math.min(Math.max(bytes[1], 0), 100),
    };
  }
  if (opcode === 0xa5) {
    const view = new DataView(
      bytes.buffer,
      bytes.byteOffset,
      bytes.byteLength,
    );
    return {
      type: "move",
      moveTimesMs: Array.from({ length: 5 }, (_, index) =>
        view.getUint16(1 + index * 2, false),
      ),
      counter: bytes[11],
      moves: Array.from({ length: 5 }, (_, index) => {
        const code = readBits(bytes, 96 + index * 5, 5);
        return MOVE_TABLE[code] ?? "";
      }),
    };
  }
  if (opcode === 0xab) {
    const view = new DataView(
      bytes.buffer,
      bytes.byteOffset,
      bytes.byteLength,
    );
    const scale = 2 ** 30;
    const w = view.getInt32(1, true) / scale;
    const x = view.getInt32(5, true) / scale;
    const z = -view.getInt32(9, true) / scale;
    const y = view.getInt32(13, true) / scale;
    return { type: "gyro", quaternion: [x, y, z, w] };
  }
  return { type: "ignored", opcode };
}
