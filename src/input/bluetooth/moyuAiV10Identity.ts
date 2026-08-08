const MAC_PATTERN = /^[0-9A-F]{12}$/;
const DEVICE_PREFIX = "WCU_MY32";
const PLACEHOLDER_MACS = new Set([
  "000000000000",
  "FFFFFFFFFFFF",
  "AABBCCDDEEFF",
  "123456789ABC",
]);
const STORAGE_PREFIX = "cube-pulse:moyu-v10-mac:";
const STORAGE_NAME_PREFIX = "cube-pulse:moyu-v10-mac-name:";
const PROFILE_STORAGE_KEY = "kyubey.bluetooth-devices.v1";
const SELECTED_PROFILE_STORAGE_KEY = "kyubey.bluetooth-device-selection.v1";

type MacStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface MoyuDeviceProfile {
  name: string;
  mac: string;
}

function browserStorage(): MacStorage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function normalizeMacAddress(value: string): string {
  return value.replace(/[^0-9a-f]/gi, "").toUpperCase();
}

export function formatMacAddress(value: string): string {
  return normalizeMacAddress(value)
    .match(/.{1,2}/g)
    ?.join(":") ?? "";
}

export function validateMoyuMacAddress(
  value: string,
  deviceName?: string,
): string {
  const normalized = normalizeMacAddress(value);
  if (
    !MAC_PATTERN.test(normalized) ||
    PLACEHOLDER_MACS.has(normalized)
  ) {
    throw new Error("请输入魔方完整的 12 位 MAC 地址");
  }

  const advertisedSuffix = deviceName
    ?.toUpperCase()
    .match(/WCU_MY32[_-]?([0-9A-F]{4})$/)?.[1];
  if (advertisedSuffix && !normalized.endsWith(advertisedSuffix)) {
    throw new Error("MAC 地址与所选魔方广播名称不匹配");
  }
  return normalized;
}

export function loadMoyuDeviceProfiles(
  storage: MacStorage | undefined = browserStorage(),
): MoyuDeviceProfile[] {
  if (!storage) {
    return [];
  }
  try {
    const value = JSON.parse(storage.getItem(PROFILE_STORAGE_KEY) ?? "[]");
    if (!Array.isArray(value)) {
      return [];
    }
    const names = new Set<string>();
    const macs = new Set<string>();
    return value.flatMap((item): MoyuDeviceProfile[] => {
      if (!item || typeof item !== "object") {
        return [];
      }
      const candidate = item as { name?: unknown; mac?: unknown };
      const name = typeof candidate.name === "string"
        ? candidate.name.trim()
        : "";
      if (!name || names.has(name)) {
        return [];
      }
      try {
        const mac = validateMoyuMacAddress(String(candidate.mac ?? ""));
        if (macs.has(mac)) {
          return [];
        }
        names.add(name);
        macs.add(mac);
        return [{ name, mac }];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

export function saveMoyuDeviceProfile(
  nameValue: string,
  macValue: string,
  storage: MacStorage | undefined = browserStorage(),
): MoyuDeviceProfile[] {
  if (!storage) {
    throw new Error("当前浏览器无法保存蓝牙设备");
  }
  const name = nameValue.trim();
  if (!name) {
    throw new Error("请输入设备名称");
  }
  const profiles = loadMoyuDeviceProfiles(storage);
  if (profiles.some((profile) => profile.name === name)) {
    throw new Error("设备名称不能重复");
  }
  const mac = validateMoyuMacAddress(macValue);
  const next = [
    ...profiles.filter((profile) => profile.mac !== mac),
    { name, mac },
  ];
  storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function loadSelectedMoyuDeviceMac(
  storage: MacStorage | undefined = browserStorage(),
): string {
  const selected = normalizeMacAddress(
    storage?.getItem(SELECTED_PROFILE_STORAGE_KEY) ?? "",
  );
  return loadMoyuDeviceProfiles(storage).some(
    (profile) => profile.mac === selected,
  ) ? selected : "";
}

export function saveSelectedMoyuDeviceMac(
  value: string,
  storage: MacStorage | undefined = browserStorage(),
): string {
  if (!storage) {
    return "";
  }
  const selected = normalizeMacAddress(value);
  if (!loadMoyuDeviceProfiles(storage).some(
    (profile) => profile.mac === selected,
  )) {
    storage.removeItem(SELECTED_PROFILE_STORAGE_KEY);
    return "";
  }
  storage.setItem(SELECTED_PROFILE_STORAGE_KEY, selected);
  return selected;
}

export function isMoyuAiV10Name(name?: string | null): boolean {
  return name?.toUpperCase().startsWith(DEVICE_PREFIX) ?? false;
}

export function macToReversedSalt(normalizedMac: string): Uint8Array {
  const bytes = normalizedMac.match(/.{2}/g);
  if (!bytes || bytes.length !== 6) {
    throw new Error("MAC 地址格式无效");
  }
  return Uint8Array.from(bytes.reverse().map((value) => Number.parseInt(value, 16)));
}

export function loadRememberedMoyuMac(
  deviceId: string,
  storage: MacStorage | undefined = browserStorage(),
  deviceName?: string | null,
): string | null {
  if (!storage) {
    return null;
  }
  const deviceKey = `${STORAGE_PREFIX}${deviceId}`;
  const nameKey = deviceName
    ? `${STORAGE_NAME_PREFIX}${deviceName.trim().toUpperCase()}`
    : null;
  for (const key of [deviceKey, nameKey]) {
    if (!key) {
      continue;
    }
    const stored = storage.getItem(key);
    if (!stored) {
      continue;
    }
    try {
      const normalized = validateMoyuMacAddress(
        stored,
        deviceName ?? undefined,
      );
      if (key !== deviceKey) {
        storage.setItem(deviceKey, normalized);
      }
      if (nameKey && key !== nameKey) {
        storage.setItem(nameKey, normalized);
      }
      return normalized;
    } catch {
      storage.removeItem(key);
    }
  }
  return null;
}

export function rememberMoyuMac(
  deviceId: string,
  normalizedMac: string,
  storage: MacStorage | undefined = browserStorage(),
  deviceName?: string | null,
): void {
  if (!storage) {
    return;
  }
  const validated = validateMoyuMacAddress(
    normalizedMac,
    deviceName ?? undefined,
  );
  storage.setItem(`${STORAGE_PREFIX}${deviceId}`, validated);
  if (deviceName) {
    storage.setItem(
      `${STORAGE_NAME_PREFIX}${deviceName.trim().toUpperCase()}`,
      validated,
    );
  }
}

export function forgetRememberedMoyuMac(
  deviceId: string,
  storage: MacStorage | undefined = browserStorage(),
  deviceName?: string | null,
): void {
  storage?.removeItem(`${STORAGE_PREFIX}${deviceId}`);
  if (deviceName) {
    storage?.removeItem(
      `${STORAGE_NAME_PREFIX}${deviceName.trim().toUpperCase()}`,
    );
  }
}
