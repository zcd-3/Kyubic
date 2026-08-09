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
import { EDGE_BUFFER_STICKERS } from "../bld/bldTypes";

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
      version: 4,
      display: {
        bldRecommendedCodeCloseTime: "never",
        manualScrambleButton: false,
        bldCodeHover: {
          mnemonicEnabled: false,
          formulaEnabled: false,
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

  it("persists V4 display settings", () => {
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
          showAlgorithm: false,
          showCommutator: true,
        },
      },
    });

    expect(repository.load().display).toEqual({
      bldRecommendedCodeCloseTime: "never",
      manualScrambleButton: true,
      bldCodeHover: {
        mnemonicEnabled: true,
        formulaEnabled: true,
        showAlgorithm: false,
        showCommutator: true,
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

  it("repairs a formula hover setting with no selected content", () => {
    const normalized = normalizeAppSettings({
      ...structuredClone(DEFAULT_APP_SETTINGS),
      display: {
        ...structuredClone(DEFAULT_APP_SETTINGS.display),
        bldCodeHover: {
          mnemonicEnabled: false,
          formulaEnabled: true,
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
});
