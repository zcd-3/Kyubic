import {
  APP_SETTINGS_STORAGE_KEY,
  DEFAULT_APP_SETTINGS,
  normalizeAppSettings,
  type AppSettingsV1,
} from "./appSettings";

export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class AppSettingsRepository {
  constructor(
    private readonly storage: SettingsStorage | null =
      typeof localStorage === "undefined" ? null : localStorage,
  ) {}

  load(): AppSettingsV1 {
    if (!this.storage) {
      return structuredClone(DEFAULT_APP_SETTINGS);
    }
    try {
      const raw = this.storage.getItem(APP_SETTINGS_STORAGE_KEY);
      return raw
        ? normalizeAppSettings(JSON.parse(raw) as unknown)
        : structuredClone(DEFAULT_APP_SETTINGS);
    } catch {
      return structuredClone(DEFAULT_APP_SETTINGS);
    }
  }

  save(settings: AppSettingsV1): AppSettingsV1 {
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
}
