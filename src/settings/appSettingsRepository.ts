import {
  APP_SETTINGS_STORAGE_KEY,
  DEFAULT_APP_SETTINGS,
  LEGACY_APP_SETTINGS_STORAGE_KEYS,
  normalizeAppSettings,
  type AppSettingsV8,
} from "./appSettings";

export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function browserStorage(): SettingsStorage | null {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export class AppSettingsRepository {
  constructor(
    private readonly storage: SettingsStorage | null =
      browserStorage(),
  ) {}

  load(): AppSettingsV8 {
    if (!this.storage) {
      return structuredClone(DEFAULT_APP_SETTINGS);
    }
    try {
      const raw = this.storage.getItem(APP_SETTINGS_STORAGE_KEY);
      if (raw) {
        return normalizeAppSettings(JSON.parse(raw) as unknown);
      }
      for (const key of LEGACY_APP_SETTINGS_STORAGE_KEYS) {
        const legacy = this.storage.getItem(key);
        if (legacy) {
          return normalizeAppSettings(JSON.parse(legacy) as unknown);
        }
      }
      return structuredClone(DEFAULT_APP_SETTINGS);
    } catch {
      return structuredClone(DEFAULT_APP_SETTINGS);
    }
  }

  save(settings: AppSettingsV8): AppSettingsV8 {
    const normalized = normalizeAppSettings(settings);
    if (!this.storage) {
      throw new Error("当前浏览器无法保存设置");
    }
    this.storage.setItem(
      APP_SETTINGS_STORAGE_KEY,
      JSON.stringify(normalized),
    );
    return structuredClone(normalized);
  }

  loadLegacyBldRecommendationMode(): "random" | "adaptive" | null {
    if (!this.storage) {
      return null;
    }
    try {
      const raw = LEGACY_APP_SETTINGS_STORAGE_KEYS
        .map((key) => this.storage!.getItem(key))
        .find((value) => value !== null);
      if (!raw) {
        return null;
      }
      const recommendation = (JSON.parse(raw) as {
        learning?: { bldRecommendation?: {
          formulaEnabled?: unknown;
          mnemonicEnabled?: unknown;
        } };
      }).learning?.bldRecommendation;
      return recommendation?.formulaEnabled === true ||
          recommendation?.mnemonicEnabled === true
        ? "adaptive"
        : "random";
    } catch {
      return null;
    }
  }
}
