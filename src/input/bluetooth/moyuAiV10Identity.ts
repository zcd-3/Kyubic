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

type MacStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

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
