const MAC_PATTERN = /^[0-9A-F]{12}$/;
const DEVICE_PREFIX = "WCU_MY32";
const PLACEHOLDER_MACS = new Set([
  "000000000000",
  "FFFFFFFFFFFF",
  "AABBCCDDEEFF",
  "123456789ABC",
]);
const STORAGE_PREFIX = "cube-pulse:moyu-v10-mac:";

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
): string | null {
  if (!storage) {
    return null;
  }
  const key = `${STORAGE_PREFIX}${deviceId}`;
  const stored = storage.getItem(key);
  if (!stored) {
    return null;
  }
  try {
    return validateMoyuMacAddress(stored);
  } catch {
    storage.removeItem(key);
    return null;
  }
}

export function rememberMoyuMac(
  deviceId: string,
  normalizedMac: string,
  storage: MacStorage | undefined = browserStorage(),
): void {
  storage?.setItem(
    `${STORAGE_PREFIX}${deviceId}`,
    validateMoyuMacAddress(normalizedMac),
  );
}

export function forgetRememberedMoyuMac(
  deviceId: string,
  storage: MacStorage | undefined = browserStorage(),
): void {
  storage?.removeItem(`${STORAGE_PREFIX}${deviceId}`);
}
