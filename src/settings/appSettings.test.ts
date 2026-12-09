import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { App } from "../app/App";
vi.mock("../PwaStatus", () => ({ PwaStatus: () => null }));
import {
  APP_SETTINGS_STORAGE_KEY,
  DEFAULT_APP_SETTINGS,
  DEFAULT_BLD_SETTINGS,
  getBldLetterColumnError,
  normalizeAppSettings,
} from "./appSettings";
import {
  AppSettingsRepository,
  type SettingsStorage,
} from "./appSettingsRepository";
import {
  areSameBldPiece,
  EDGE_BUFFER_STICKERS,
} from "../bld/bldTypes";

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
  it("starts with defaults when the localStorage getter throws", () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() { throw new DOMException("denied", "SecurityError"); },
    });
    try {
      const repository = new AppSettingsRepository();
      expect(repository.load()).toEqual(DEFAULT_APP_SETTINGS);
      expect(() => repository.save(DEFAULT_APP_SETTINGS)).toThrow("无法保存设置");
      expect(() => renderToStaticMarkup(createElement(App))).not.toThrow();
    } finally {
      if (original) Object.defineProperty(globalThis, "localStorage", original);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  });
  it("defaults to both CFOP colors with Manual hidden", () => {
    const loaded = new AppSettingsRepository(new MemoryStorage()).load();

    expect(loaded).toEqual(DEFAULT_APP_SETTINGS);
    expect(loaded.display.manualScrambleButton).toBe(false);
    expect(loaded.display.gyroFollowEnabled).toBe(true);
    expect(loaded.manualTimer).toEqual({ enabled: false, key: "Space" });
    expect(loaded.methods.bld).toMatchObject({
      version: 3,
      edgeFloatingPosition: "UB",
      cornerFloatingPosition: "URB",
    });
  });

  it("migrates V1/V2 settings without retaining AI", () => {
    expect(
      normalizeAppSettings({
        version: 2,
        ai: { enabled: true },
        display: { bldRecommendedCodeCloseTime: "never" },
        methods: {
          cfop: { crossColors: ["yellow"] },
          bld: {
            version: 1,
            edgeBuffer: "FU",
            cornerBuffer: "FRU",
            orientation: { up: "yellow", front: "green" },
          },
        },
      }),
    ).toEqual({
      version: 8,
      manualTimer: { enabled: false, key: "Space" },
      display: {
        bldRecommendedCodeCloseTime: "never",
        manualScrambleButton: false,
        gyroFollowEnabled: true,
        bldCodeHover: {
          mnemonicEnabled: false,
          formulaEnabled: false,
          showFamiliarity: true,
          showAlgorithm: true,
          showCommutator: true,
        },
      },
      methods: {
        cfop: { crossColors: ["yellow"] },
        bld: {
          ...DEFAULT_BLD_SETTINGS,
          edgeBuffer: "FU",
          cornerBuffer: "FRU",
          orientation: { up: "yellow", front: "green" },
        },
      },
    });
  });

  it("persists a custom timer key and falls back when it conflicts with cube turns", () => {
    const repository = new AppSettingsRepository(new MemoryStorage());
    repository.save({
      ...DEFAULT_APP_SETTINGS,
      manualTimer: { enabled: true, key: "X" },
    });
    expect(repository.load().manualTimer).toEqual({ enabled: true, key: "X" });
    expect(normalizeAppSettings({
      ...DEFAULT_APP_SETTINGS,
      manualTimer: { enabled: true, key: "R" },
    }).manualTimer).toEqual({ enabled: true, key: "Space" });
  });

  it("persists V8 display settings without legacy recommendation switches", () => {
    const storage = new MemoryStorage();
    const repository = new AppSettingsRepository(storage);
    repository.save({
      ...structuredClone(DEFAULT_APP_SETTINGS),
      display: {
        bldRecommendedCodeCloseTime: "never",
        manualScrambleButton: true,
        gyroFollowEnabled: false,
        bldCodeHover: {
          mnemonicEnabled: true,
          formulaEnabled: true,
          showFamiliarity: false,
          showAlgorithm: false,
          showCommutator: true,
        },
      },
    });

    expect(repository.load().display).toEqual({
      bldRecommendedCodeCloseTime: "never",
      manualScrambleButton: true,
      gyroFollowEnabled: false,
      bldCodeHover: {
        mnemonicEnabled: true,
        formulaEnabled: true,
        showFamiliarity: false,
        showAlgorithm: false,
        showCommutator: true,
      },
    });
    expect(repository.load()).not.toHaveProperty("learning");
  });

  it("loads V5 settings and fills the new floating positions", () => {
    const storage = new MemoryStorage();
    const legacy = structuredClone(DEFAULT_APP_SETTINGS) as unknown as {
      version: number;
      methods: {
        bld: Record<string, unknown>;
      };
    };
    legacy.version = 5;
    legacy.methods.bld.version = 2;
    legacy.methods.bld.edgeBuffer = "FU";
    delete legacy.methods.bld.edgeFloatingPosition;
    delete legacy.methods.bld.cornerFloatingPosition;
    storage.values.set("cube-pulse.settings.v5", JSON.stringify(legacy));

    expect(new AppSettingsRepository(storage).load()).toMatchObject({
      version: 8,
      methods: {
        bld: {
          version: 3,
          edgeBuffer: "FU",
          edgeFloatingPosition: "UB",
          cornerFloatingPosition: "URB",
        },
      },
    });
  });

  it("loads V6 settings while dropping FSRS parameters", () => {
    const storage = new MemoryStorage();
    const legacy = {
      ...structuredClone(DEFAULT_APP_SETTINGS),
      version: 6,
      learning: {
        fsrs: { requestRetention: 0.99, maximumIntervalDays: 1 },
        bldRecommendation: {
          formulaEnabled: true,
          mnemonicEnabled: false,
        },
      },
    };
    storage.values.set("cube-pulse.settings.v6", JSON.stringify(legacy));

    const loaded = new AppSettingsRepository(storage).load();
    expect(loaded.version).toBe(8);
    expect(loaded).not.toHaveProperty("learning");
    expect(new AppSettingsRepository(storage).loadLegacyBldRecommendationMode())
      .toBe("adaptive");
  });

  it("falls back when persisted JSON or a letter column is invalid", () => {
    const storage = new MemoryStorage();
    storage.values.set(APP_SETTINGS_STORAGE_KEY, "{broken");
    expect(new AppSettingsRepository(storage).load()).toEqual(
      DEFAULT_APP_SETTINGS,
    );

    const custom = structuredClone(DEFAULT_APP_SETTINGS);
    custom.methods.bld.letters.edges.UR =
      custom.methods.bld.letters.edges.UL;
    const normalized = normalizeAppSettings(custom);
    expect(normalized.methods.bld.letters.edges).toEqual(
      DEFAULT_BLD_SETTINGS.letters.edges,
    );
  });

  it("allows letters used only by the hidden buffer piece", () => {
    const custom = structuredClone(DEFAULT_APP_SETTINGS);
    custom.methods.bld.letters.edges.UR =
      custom.methods.bld.letters.edges.UF;

    expect(
      normalizeAppSettings(custom).methods.bld.letters.edges.UR,
    ).toBe("A");
  });

  it("validates uppercase unique letters within one column", () => {
    const valid = structuredClone(DEFAULT_BLD_SETTINGS.letters.edges);
    expect(getBldLetterColumnError(valid, EDGE_BUFFER_STICKERS)).toBeNull();

    valid.UR = "a";
    expect(getBldLetterColumnError(valid, EDGE_BUFFER_STICKERS)).toMatch(
      /大写/,
    );
    valid.UR = valid.UF;
    expect(getBldLetterColumnError(valid, EDGE_BUFFER_STICKERS)).toMatch(
      /重复/,
    );
  });

  it("compares BLD positions by physical piece", () => {
    expect(areSameBldPiece("UB", "BU")).toBe(true);
    expect(areSameBldPiece("URB", "RBU")).toBe(true);
    expect(areSameBldPiece("URB", "BUR")).toBe(true);
    expect(areSameBldPiece("UB", "UF")).toBe(false);
  });

  it("persists valid floating positions", () => {
    const storage = new MemoryStorage();
    const custom = structuredClone(DEFAULT_APP_SETTINGS);
    custom.methods.bld.edgeFloatingPosition = "UR";
    custom.methods.bld.cornerFloatingPosition = "UBL";

    const repository = new AppSettingsRepository(storage);
    repository.save(custom);

    expect(repository.load().methods.bld).toMatchObject({
      edgeFloatingPosition: "UR",
      cornerFloatingPosition: "UBL",
    });
  });

  it("repairs invalid colors, orientation and close time", () => {
    const normalized = normalizeAppSettings({
      version: 3,
      display: { bldRecommendedCodeCloseTime: "unknown" },
      methods: {
        cfop: { crossColors: [] },
        bld: {
          edgeBuffer: "FU",
          cornerBuffer: "FRU",
          orientation: { up: "yellow", front: "white" },
        },
      },
    });

    expect(normalized.methods.cfop.crossColors).toEqual(["white", "yellow"]);
    expect(normalized.methods.bld.orientation.front).not.toBe("white");
    expect(normalized.display.bldRecommendedCodeCloseTime).toBe(
      "scramble-complete",
    );
  });

  it("repairs invalid floating positions", () => {
    const custom = structuredClone(DEFAULT_APP_SETTINGS) as unknown as {
      methods: { bld: Record<string, unknown> };
    };
    custom.methods.bld.edgeFloatingPosition = "invalid";
    custom.methods.bld.cornerFloatingPosition = "UBR";

    expect(normalizeAppSettings(custom).methods.bld).toMatchObject({
      edgeFloatingPosition: "UB",
      cornerFloatingPosition: "URB",
    });
  });

  it("repairs a formula hover setting with no selected content", () => {
    const normalized = normalizeAppSettings({
      ...structuredClone(DEFAULT_APP_SETTINGS),
      display: {
        ...structuredClone(DEFAULT_APP_SETTINGS.display),
        bldCodeHover: {
          mnemonicEnabled: false,
          formulaEnabled: true,
          showFamiliarity: true,
          showAlgorithm: false,
          showCommutator: false,
        },
      },
    });

    expect(normalized.display.bldCodeHover).toMatchObject({
      formulaEnabled: true,
      showAlgorithm: true,
      showCommutator: true,
    });
  });

  it("drops legacy FSRS parameters when migrating V6 settings", () => {
    const legacy = {
      ...structuredClone(DEFAULT_APP_SETTINGS),
      version: 6,
      learning: {
        fsrs: { requestRetention: 0.99, maximumIntervalDays: 1 },
      },
    };

    expect(normalizeAppSettings(legacy)).toEqual(DEFAULT_APP_SETTINGS);
    expect(normalizeAppSettings(legacy)).not.toHaveProperty("learning");
  });

  it("drops the former hover rating setting", () => {
    const custom = structuredClone(DEFAULT_APP_SETTINGS) as unknown as {
      display: { bldCodeHover: Record<string, unknown> };
    };
    custom.display.bldCodeHover.showFamiliarity = false;
    custom.display.bldCodeHover.showRating = false;

    expect(
      normalizeAppSettings(custom).display.bldCodeHover,
    ).toEqual({
      mnemonicEnabled: false,
      formulaEnabled: false,
      showFamiliarity: false,
      showAlgorithm: true,
      showCommutator: true,
    });
  });
});
