import { afterEach, describe, expect, it, vi } from "vitest";
import {
  formatMacAddress,
  forgetRememberedMoyuMac,
  loadMoyuDeviceProfiles,
  loadSelectedMoyuDeviceMac,
  loadRememberedMoyuMac,
  normalizeMacAddress,
  rememberMoyuMac,
  saveMoyuDeviceProfile,
  saveSelectedMoyuDeviceMac,
  validateMoyuMacAddress,
} from "./moyuAiV10Identity";
import {
  createSafeRequest,
  MOYU_NOTIFY_CHARACTERISTIC,
  MoyuAiV10Cipher,
  parseMoyuPacket,
} from "./moyuAiV10Protocol";
import { MoyuAiV10Input } from "./MoyuAiV10Input";

afterEach(() => vi.unstubAllGlobals());

function writeBits(
  bytes: Uint8Array,
  bitOffset: number,
  bitLength: number,
  value: number,
): void {
  for (let index = 0; index < bitLength; index += 1) {
    const absolute = bitOffset + index;
    const shift = bitLength - index - 1;
    const bit = (value >> shift) & 1;
    bytes[Math.floor(absolute / 8)] |= bit << (7 - (absolute % 8));
  }
}

describe("Moyu WeiLong V10 AI protocol", () => {
  it("normalizes and validates a device-bound MAC", () => {
    expect(normalizeMacAddress("aa:bb:cc:dd:61:5d")).toBe(
      "AABBCCDD615D",
    );
    expect(formatMacAddress("aabbccdd615d")).toBe(
      "AA:BB:CC:DD:61:5D",
    );
    expect(
      validateMoyuMacAddress("AA:BB:CC:DD:61:5D", "WCU_MY32_615D"),
    ).toBe("AABBCCDD615D");
    expect(() =>
      validateMoyuMacAddress(
        "AA:BB:CC:DD:11:22",
        "WCU_MY32_615D",
      ),
    ).toThrow(/广播名称不匹配/);
    expect(() =>
      validateMoyuMacAddress("AA:BB:CC:DD:EE:FF"),
    ).toThrow(/完整的 12 位/);
  });

  it("remembers a verified MAC for the same browser device id", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    };

    expect(loadRememberedMoyuMac("device-1", storage)).toBeNull();
    rememberMoyuMac("device-1", "A1B2C3D4615D", storage);
    expect(loadRememberedMoyuMac("device-1", storage)).toBe(
      "A1B2C3D4615D",
    );
    expect(loadRememberedMoyuMac("device-2", storage)).toBeNull();
    forgetRememberedMoyuMac("device-1", storage);
    expect(loadRememberedMoyuMac("device-1", storage)).toBeNull();
  });

  it("restores a verified MAC by device name when the browser id changes", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    };
    const deviceName = "WCU_MY32_615D";

    rememberMoyuMac(
      "old-device-id",
      "A1B2C3D4615D",
      storage,
    );
    expect(
      loadRememberedMoyuMac(
        "old-device-id",
        storage,
        deviceName,
      ),
    ).toBe("A1B2C3D4615D");

    expect(
      loadRememberedMoyuMac(
        "new-device-id",
        storage,
        deviceName,
      ),
    ).toBe("A1B2C3D4615D");
    expect(
      loadRememberedMoyuMac("new-device-id", storage),
    ).toBe("A1B2C3D4615D");
  });

  it("persists named device profiles and rejects duplicate names", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    };

    saveMoyuDeviceProfile("主力", "A1B2C3D4615D", storage);
    saveMoyuDeviceProfile("备用", "A1B2C3D4625E", storage);

    expect(loadMoyuDeviceProfiles(storage)).toEqual([
      { name: "主力", mac: "A1B2C3D4615D" },
      { name: "备用", mac: "A1B2C3D4625E" },
    ]);
    expect(() =>
      saveMoyuDeviceProfile("主力", "A1B2C3D4635F", storage),
    ).toThrow("设备名称不能重复");
  });

  it("restores the last selected device profile", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    };

    saveMoyuDeviceProfile("主力", "A1B2C3D4615D", storage);
    saveMoyuDeviceProfile("备用", "A1B2C3D4625E", storage);
    saveSelectedMoyuDeviceMac("A1:B2:C3:D4:62:5E", storage);

    expect(loadSelectedMoyuDeviceMac(storage)).toBe("A1B2C3D4625E");
  });

  it("waits for an explicit connect even when the MAC is remembered", async () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    };
    const deviceName = "WCU_MY32_615D";
    rememberMoyuMac("device-1", "A1B2C3D4615D", storage, deviceName);
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("navigator", {
      bluetooth: {
        requestDevice: vi.fn().mockResolvedValue({
          id: "device-1",
          name: deviceName,
          addEventListener: vi.fn(),
        }),
      },
    });

    const input = new MoyuAiV10Input();
    expect((await input.requestDevice()).rememberedMac).toBe(
      "A1B2C3D4615D",
    );
    expect(input.getSnapshot().connectionState).toBe("awaiting-mac");
  });

  it("connects an unsolved cube and continues receiving moves after Reset", async () => {
    const mac = "AABBCCDD615D";
    const cipher = new MoyuAiV10Cipher(mac);
    const status = new Uint8Array(20);
    status[0] = 0xa3;
    status[19] = 42;
    Array.from({ length: 48 }, (_, index) => (Math.floor(index / 8) + 1) % 6)
      .forEach((facelet, index) => writeBits(status, 8 + index * 3, 3, facelet));
    expect(parseMoyuPacket(status)).toMatchObject({ solved: false });

    const notify = Object.assign(new EventTarget(), {
      value: new DataView(cipher.encrypt(status).buffer),
      startNotifications: vi.fn().mockResolvedValue(undefined),
    });
    const write = {
      properties: { writeWithoutResponse: true },
      writeValueWithoutResponse: vi.fn(async (request: ArrayBuffer) => {
        if (cipher.decrypt(new Uint8Array(request))[0] === 0xa3) {
          notify.dispatchEvent(new Event("characteristicvaluechanged"));
        }
      }),
    };
    const service = {
      getCharacteristic: vi.fn(async (uuid: string) =>
        uuid === MOYU_NOTIFY_CHARACTERISTIC ? notify : write),
    };
    const gatt = {
      connected: true,
      connect: vi.fn().mockResolvedValue({
        getPrimaryService: vi.fn().mockResolvedValue(service),
      }),
      disconnect: vi.fn(),
    };
    vi.stubGlobal("navigator", {
      bluetooth: {
        requestDevice: vi.fn().mockResolvedValue({
          id: "device-1",
          name: "WCU_MY32_615D",
          gatt,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }),
      },
    });

    const input = new MoyuAiV10Input();
    await input.requestDevice();
    await expect(input.connect(mac, false)).resolves.toBeUndefined();
    expect(input.getSnapshot()).toMatchObject({
      connectionState: "connected",
      error: null,
    });
    notify.dispatchEvent(new Event("characteristicvaluechanged"));
    expect(input.getSnapshot().connectionState).toBe("connected");
    expect(gatt.disconnect).not.toHaveBeenCalled();

    input.start();
    const onMove = vi.fn();
    const onOrientation = vi.fn();
    input.subscribe(onMove);
    input.subscribeOrientation(onOrientation);
    input.resetSessionTiming();

    const gyro = new Uint8Array(20);
    gyro[0] = 0xab;
    notify.value = new DataView(cipher.encrypt(gyro).buffer);
    notify.dispatchEvent(new Event("characteristicvaluechanged"));
    expect(input.getLatestOrientation()).toBeNull();
    expect(input.getSnapshot().connectionState).toBe("connected");

    const gyroData = new DataView(gyro.buffer);
    [0.5, -0.5, -0.5, 0.5].forEach((value, index) =>
      gyroData.setInt32(1 + index * 4, value * 2 ** 30, true),
    );
    notify.value = new DataView(cipher.encrypt(gyro).buffer);
    notify.dispatchEvent(new Event("characteristicvaluechanged"));
    expect(input.getLatestOrientation()).toEqual([-0.5, 0.5, 0.5, 0.5]);
    expect(onOrientation).toHaveBeenCalledExactlyOnceWith(
      [-0.5, 0.5, 0.5, 0.5],
      expect.any(Number),
    );
    expect(onMove).not.toHaveBeenCalled();

    const move = new Uint8Array(20);
    move[0] = 0xa5;
    move[11] = 43;
    writeBits(move, 96, 5, 10);
    notify.value = new DataView(cipher.encrypt(move).buffer);
    notify.dispatchEvent(new Event("characteristicvaluechanged"));
    expect(onMove).toHaveBeenCalledWith(expect.objectContaining({
      move: "R",
      source: "bluetooth",
      sequence: 1,
    }));
    input.disconnect();
    expect(input.getLatestOrientation()).toBeNull();
  });

  it("round-trips encrypted packets and limits requests to read-only opcodes", () => {
    const cipher = new MoyuAiV10Cipher("AABBCCDD615D");
    const plain = Uint8Array.from(
      { length: 20 },
      (_, index) => (index * 13) & 0xff,
    );
    expect(cipher.decrypt(cipher.encrypt(plain))).toEqual(plain);

    const request = createSafeRequest(cipher, 0xa3);
    expect(cipher.decrypt(request)[0]).toBe(0xa3);
    expect(() =>
      createSafeRequest(cipher, 0xac as 0xa1),
    ).toThrow(/安全白名单/);
  });

  it("decodes move counters, device timing and prime moves", () => {
    const packet = new Uint8Array(20);
    packet[0] = 0xa5;
    const view = new DataView(packet.buffer);
    [120, 250, 380, 510, 640].forEach((value, index) =>
      view.setUint16(1 + index * 2, value, false),
    );
    packet[11] = 42;
    [5, 10, 1, 6, 9].forEach((value, index) =>
      writeBits(packet, 96 + index * 5, 5, value),
    );

    expect(parseMoyuPacket(packet)).toEqual({
      type: "move",
      counter: 42,
      moveTimesMs: [120, 250, 380, 510, 640],
      moves: ["U'", "R", "F'", "D", "L'"],
    });
  });
});
