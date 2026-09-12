import type { InputMode } from "../types/input";
import type { SolveMethod } from "../types/records";
import {
  BLD_CODE_LENGTH_LIMITS,
  type BldCodeLengthLimit,
  type BldRecommendationMode,
  type BldScrambleFilter,
} from "../bld/bldTypes";

export const SOLVE_PREFERENCE_STORAGE_KEY =
  "cube-pulse.solve-preferences.v3";
const LEGACY_SOLVE_PREFERENCE_V2_STORAGE_KEY =
  "cube-pulse.solve-preferences.v2";
const LEGACY_SOLVE_PREFERENCE_STORAGE_KEY =
  "cube-pulse.solve-preferences.v1";

export interface SolvePreferencesV3 {
  version: 3;
  method: Exclude<SolveMethod, "roux">;
  inputMode: InputMode;
  bldFilter: BldScrambleFilter;
  bldCodeLengthLimit: BldCodeLengthLimit;
  bldRecommendationMode: BldRecommendationMode;
}

export const DEFAULT_SOLVE_PREFERENCES: SolvePreferencesV3 = {
  version: 3,
  method: "cfop",
  inputMode: "keyboard",
  bldFilter: "none",
  bldCodeLengthLimit: 13,
  bldRecommendationMode: "random",
};

type SolvePreferenceStorage = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): SolvePreferenceStorage | null {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function normalizeSolvePreferences(
  value: unknown,
  legacyRecommendationMode: BldRecommendationMode,
): SolvePreferencesV3 {
  const candidate =
    value && typeof value === "object"
      ? (value as Partial<SolvePreferencesV3>)
      : {};
  const storedCodeLength = (candidate as {
    bldCodeLengthLimit?: unknown;
  }).bldCodeLengthLimit;
  return {
    version: 3,
    method:
      candidate.method === "bld" || candidate.method === "cfop"
        ? candidate.method
        : DEFAULT_SOLVE_PREFERENCES.method,
    inputMode:
      candidate.inputMode === "bluetooth" ||
      candidate.inputMode === "keyboard"
        ? candidate.inputMode
        : DEFAULT_SOLVE_PREFERENCES.inputMode,
    bldFilter:
      candidate.bldFilter === "edges-solved" ||
      candidate.bldFilter === "corners-solved"
        ? candidate.bldFilter
        : DEFAULT_SOLVE_PREFERENCES.bldFilter,
    bldCodeLengthLimit: storedCodeLength === 0
      ? 13
      : BLD_CODE_LENGTH_LIMITS.includes(
        storedCodeLength as (typeof BLD_CODE_LENGTH_LIMITS)[number],
      )
        ? storedCodeLength as BldCodeLengthLimit
        : DEFAULT_SOLVE_PREFERENCES.bldCodeLengthLimit,
    bldRecommendationMode:
      candidate.bldRecommendationMode === "adaptive" ||
        candidate.bldRecommendationMode === "random"
        ? candidate.bldRecommendationMode
        : legacyRecommendationMode,
  };
}

export class SolvePreferenceRepository {
  constructor(
    private readonly storage: SolvePreferenceStorage | null =
      browserStorage(),
  ) {}

  load(
    legacyRecommendationMode: BldRecommendationMode = "random",
  ): SolvePreferencesV3 {
    if (!this.storage) {
      return { ...DEFAULT_SOLVE_PREFERENCES };
    }
    try {
      const current = this.storage.getItem(SOLVE_PREFERENCE_STORAGE_KEY);
      if (current) {
        return normalizeSolvePreferences(
          JSON.parse(current) as unknown,
          legacyRecommendationMode,
        );
      }
      const legacy =
        this.storage.getItem(LEGACY_SOLVE_PREFERENCE_V2_STORAGE_KEY) ??
        this.storage.getItem(LEGACY_SOLVE_PREFERENCE_STORAGE_KEY);
      const migrated = normalizeSolvePreferences(
        legacy ? JSON.parse(legacy) as unknown : null,
        legacyRecommendationMode,
      );
      this.storage.setItem(
        SOLVE_PREFERENCE_STORAGE_KEY,
        JSON.stringify(migrated),
      );
      return migrated;
    } catch {
      return { ...DEFAULT_SOLVE_PREFERENCES };
    }
  }

  save(preferences: SolvePreferencesV3): SolvePreferencesV3 {
    const normalized = normalizeSolvePreferences(
      preferences,
      preferences.bldRecommendationMode,
    );
    try {
      this.storage?.setItem(
        SOLVE_PREFERENCE_STORAGE_KEY,
        JSON.stringify(normalized),
      );
    } catch {
      // Keep selectors usable when browser storage is unavailable.
    }
    return { ...normalized };
  }
}
