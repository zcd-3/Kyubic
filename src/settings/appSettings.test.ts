import { describe, expect, it } from "vitest";
import {
  APP_SETTINGS_STORAGE_KEY,
  DEFAULT_APP_SETTINGS,
  normalizeAppSettings,
} from "./appSettings";
import {
  AppSettingsRepository,
  type SettingsStorage,
} from "./appSettingsRepository";

class MemoryStorage implements SettingsStorage {
  readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

describe("app settings", () => {
  it("uses both CFOP colors by default", () => {
    const repository = new AppSettingsRepository(new MemoryStorage());

    expect(repository.load()).toEqual(DEFAULT_APP_SETTINGS);
  });

  it("filters unknown and duplicate colors into stable order", () => {
    expect(
      normalizeAppSettings({
        version: 1,
        methods: {
          cfop: {
            crossColors: ["yellow", "white", "yellow", "red"],
          },
        },
      }),
    ).toEqual({
      version: 2,
      ai: {
        enabled: false,
      },
      display: DEFAULT_APP_SETTINGS.display,
      methods: {
        cfop: {
          crossColors: ["white", "yellow"],
        },
        bld: DEFAULT_APP_SETTINGS.methods.bld,
      },
    });
  });

  it("falls back when persisted JSON is invalid or colors are empty", () => {
    const storage = new MemoryStorage();
    storage.values.set(APP_SETTINGS_STORAGE_KEY, "{broken");
    const repository = new AppSettingsRepository(storage);
    expect(repository.load()).toEqual(DEFAULT_APP_SETTINGS);

    storage.values.set(
      APP_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        methods: { cfop: { crossColors: [] } },
      }),
    );
    expect(repository.load()).toEqual(DEFAULT_APP_SETTINGS);
  });

  it("persists normalized settings", () => {
    const storage = new MemoryStorage();
    const repository = new AppSettingsRepository(storage);

    repository.save({
      version: 2,
      ai: {
        enabled: true,
      },
      display: {
        bldRecommendedCodeCloseTime: "never",
      },
      methods: {
        cfop: { crossColors: ["yellow"] },
        bld: DEFAULT_APP_SETTINGS.methods.bld,
      },
    });

    expect(repository.load().methods.cfop.crossColors).toEqual([
      "yellow",
    ]);
    expect(repository.load().ai.enabled).toBe(true);
    expect(
      repository.load().display.bldRecommendedCodeCloseTime,
    ).toBe("never");
  });

  it("migrates V1 settings and supplies default BLD settings", () => {
    const storage = new MemoryStorage();
    storage.values.set(
      "cube-pulse.settings.v1",
      JSON.stringify({
        version: 1,
        ai: { enabled: true },
        methods: { cfop: { crossColors: ["yellow"] } },
      }),
    );

    const loaded = new AppSettingsRepository(storage).load();
    expect(loaded).toEqual({
      version: 2,
      ai: { enabled: true },
      display: DEFAULT_APP_SETTINGS.display,
      methods: {
        cfop: { crossColors: ["yellow"] },
        bld: DEFAULT_APP_SETTINGS.methods.bld,
      },
    });
  });

  it("repairs an invalid fixed orientation", () => {
    const normalized = normalizeAppSettings({
      version: 2,
      methods: {
        cfop: { crossColors: ["white"] },
        bld: {
          edgeBuffer: "FU",
          cornerBuffer: "FRU",
          orientation: { up: "yellow", front: "white" },
        },
      },
    });

    expect(normalized.methods.bld.edgeBuffer).toBe("FU");
    expect(normalized.methods.bld.cornerBuffer).toBe("FRU");
    expect(normalized.methods.bld.orientation.up).toBe("yellow");
    expect(normalized.methods.bld.orientation.front).not.toBe("white");
  });

  it("defaults an unknown recommended-code close time", () => {
    const normalized = normalizeAppSettings({
      version: 2,
      display: { bldRecommendedCodeCloseTime: "unknown" },
      methods: {
        cfop: { crossColors: ["white"] },
        bld: DEFAULT_APP_SETTINGS.methods.bld,
      },
    });

    expect(normalized.display.bldRecommendedCodeCloseTime).toBe(
      "scramble-complete",
    );
  });
});
