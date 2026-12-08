import type { InputMode } from "../types/input";
import type { SolveMethod } from "../types/records";
import {
  BLD_CODE_LENGTH_LIMITS,
  BLD_EXACT_CODE_LENGTH_MAXIMUM,
  type BldCodeLengthLimit,
  type BldMnemonicPracticeFilter,
  type BldRecommendationMode,
  type BldScrambleFilter,
} from "../bld/bldTypes";
import { normalizeBldMnemonicPractice } from "../bld/bldMnemonicPractice";
import { DEFAULT_BLD_ADAPTIVE_FORMULA_WEIGHT } from "../bld/bldRecommendation";

export const SOLVE_PREFERENCE_STORAGE_KEY =
  "cube-pulse.solve-preferences.v3";
const LEGACY_SOLVE_PREFERENCE_V2_STORAGE_KEY =
  "cube-pulse.solve-preferences.v2";
const LEGACY_SOLVE_PREFERENCE_STORAGE_KEY =
  "cube-pulse.solve-preferences.v1";

export interface SolvePreferencesV3 {
  version: 3;
  method: SolveMethod;
  inputMode: InputMode;
  bldFilter: BldScrambleFilter;
  bldCodeLengthLimit: BldCodeLengthLimit;
  bldRecommendationMode: BldRecommendationMode;
  bldAdaptiveFormulaWeight?: number;
  bldMnemonicPractice?: BldMnemonicPracticeFilter;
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

export function normalizeSolvePreferences(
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
  const bldMnemonicPractice = normalizeBldMnemonicPractice(candidate.bldMnemonicPractice);
  const bldAdaptiveFormulaWeight =
    typeof candidate.bldAdaptiveFormulaWeight === "number" &&
      Number.isInteger(candidate.bldAdaptiveFormulaWeight) &&
      candidate.bldAdaptiveFormulaWeight >= 0 &&
      candidate.bldAdaptiveFormulaWeight <= 100
      ? candidate.bldAdaptiveFormulaWeight
      : DEFAULT_BLD_ADAPTIVE_FORMULA_WEIGHT;
  const bldFilter =
    candidate.bldFilter === "edges-solved" ||
      candidate.bldFilter === "corners-solved"
      ? candidate.bldFilter
      : DEFAULT_SOLVE_PREFERENCES.bldFilter;
  const storedLimit = storedCodeLength === 0
    ? 13
    : BLD_CODE_LENGTH_LIMITS.includes(
      storedCodeLength as (typeof BLD_CODE_LENGTH_LIMITS)[number],
    )
      ? storedCodeLength as BldCodeLengthLimit
      : DEFAULT_SOLVE_PREFERENCES.bldCodeLengthLimit;
  return {
    version: 3,
    ...(bldMnemonicPractice ? { bldMnemonicPractice } : {}),
    ...(bldAdaptiveFormulaWeight !== DEFAULT_BLD_ADAPTIVE_FORMULA_WEIGHT
      ? { bldAdaptiveFormulaWeight }
      : {}),
    method:
      candidate.method === "bld" ||
        candidate.method === "cfop" ||
        candidate.method === "roux"
        ? candidate.method
        : DEFAULT_SOLVE_PREFERENCES.method,
    inputMode:
      candidate.inputMode === "bluetooth" ||
      candidate.inputMode === "keyboard"
        ? candidate.inputMode
        : DEFAULT_SOLVE_PREFERENCES.inputMode,
    bldFilter,
    bldCodeLengthLimit: bldMnemonicPractice
      ? Math.min(storedLimit, BLD_EXACT_CODE_LENGTH_MAXIMUM[bldFilter]) as BldCodeLengthLimit
      : storedLimit,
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

  saveStrict(preferences: SolvePreferencesV3): SolvePreferencesV3 {
    const normalized = normalizeSolvePreferences(
      preferences,
      preferences.bldRecommendationMode,
    );
    if (!this.storage) {
      throw new Error("当前浏览器无法保存求解偏好");
    }
    this.storage.setItem(
      SOLVE_PREFERENCE_STORAGE_KEY,
      JSON.stringify(normalized),
    );
    return { ...normalized };
  }
}
