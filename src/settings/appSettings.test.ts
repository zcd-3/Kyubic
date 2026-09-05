import { describe, expect, it } from "vitest";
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
  it("defaults to both CFOP colors with Manual hidden", () => {
    const loaded = new AppSettingsRepository(new MemoryStorage()).load();

    expect(loaded).toEqual(DEFAULT_APP_SETTINGS);
    expect(loaded.display.manualScrambleButton).toBe(false);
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
      version: 6,
      display: {
        bldRecommendedCodeCloseTime: "never",
        manualScrambleButton: false,
        bldCodeHover: {
          mnemonicEnabled: false,
          formulaEnabled: false,
          showFamiliarity: true,
          showRating: true,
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
      learning: {
        fsrs: {
          requestRetention: 0.9,
          maximumIntervalDays: 36500,
        },
        bldRecommendation: {
          formulaEnabled: false,
          mnemonicEnabled: false,
        },
      },
    });
  });

  it("persists V6 display and independent BLD recommendation settings", () => {
    const storage = new MemoryStorage();
    const repository = new AppSettingsRepository(storage);
    repository.save({
      ...structuredClone(DEFAULT_APP_SETTINGS),
      display: {
        bldRecommendedCodeCloseTime: "never",
        manualScrambleButton: true,
        bldCodeHover: {
          mnemonicEnabled: true,
          formulaEnabled: true,
          showFamiliarity: false,
          showRating: true,
          showAlgorithm: false,
          showCommutator: true,
        },
      },
      learning: {
        fsrs: {
          requestRetention: 0.95,
          maximumIntervalDays: 120,
        },
        bldRecommendation: {
          formulaEnabled: true,
          mnemonicEnabled: false,
        },
      },
    });

    expect(repository.load().display).toEqual({
      bldRecommendedCodeCloseTime: "never",
      manualScrambleButton: true,
      bldCodeHover: {
        mnemonicEnabled: true,
        formulaEnabled: true,
        showFamiliarity: false,
        showRating: true,
        showAlgorithm: false,
        showCommutator: true,
      },
    });
    expect(repository.load().learning.bldRecommendation).toEqual({
      formulaEnabled: true,
      mnemonicEnabled: false,
    });
    expect(repository.load().learning.fsrs).toEqual({
      requestRetention: 0.95,
      maximumIntervalDays: 120,
    });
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
      version: 6,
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
          showRating: true,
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

  it("repairs FSRS parameters outside the supported range", () => {
    const custom = structuredClone(DEFAULT_APP_SETTINGS);
    custom.learning.fsrs = {
      requestRetention: 1,
      maximumIntervalDays: 0,
    };

    expect(normalizeAppSettings(custom).learning.fsrs).toEqual(
      DEFAULT_APP_SETTINGS.learning.fsrs,
    );
  });

  it("migrates the former combined familiarity and rating setting", () => {
    const custom = structuredClone(DEFAULT_APP_SETTINGS) as unknown as {
      display: { bldCodeHover: Record<string, unknown> };
    };
    custom.display.bldCodeHover.showFamiliarity = false;
    delete custom.display.bldCodeHover.showRating;

    expect(
      normalizeAppSettings(custom).display.bldCodeHover,
    ).toMatchObject({
      showFamiliarity: false,
      showRating: false,
    });
  });
});
