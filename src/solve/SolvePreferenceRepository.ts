import type { InputMode } from "../types/input";
import type { SolveMethod } from "../types/records";
import {
  BLD_CODE_LENGTH_LIMITS,
  type BldCodeLengthLimit,
  type BldScrambleFilter,
} from "../bld/bldTypes";

export const SOLVE_PREFERENCE_STORAGE_KEY =
  "cube-pulse.solve-preferences.v2";
const LEGACY_SOLVE_PREFERENCE_STORAGE_KEY =
  "cube-pulse.solve-preferences.v1";

export interface SolvePreferencesV2 {
  version: 2;
  method: Exclude<SolveMethod, "roux">;
  inputMode: InputMode;
  bldFilter: BldScrambleFilter;
  bldCodeLengthLimit: BldCodeLengthLimit;
}

export const DEFAULT_SOLVE_PREFERENCES: SolvePreferencesV2 = {
  version: 2,
  method: "cfop",
  inputMode: "keyboard",
  bldFilter: "none",
  bldCodeLengthLimit: 13,
};

type SolvePreferenceStorage = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): SolvePreferenceStorage | null {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function normalizeSolvePreferences(value: unknown): SolvePreferencesV2 {
  const candidate =
    value && typeof value === "object"
      ? (value as Partial<SolvePreferencesV2>)
      : {};
  const storedCodeLength = (candidate as {
    bldCodeLengthLimit?: unknown;
  }).bldCodeLengthLimit;
  return {
    version: 2,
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
  };
}

export class SolvePreferenceRepository {
  constructor(
    private readonly storage: SolvePreferenceStorage | null =
      browserStorage(),
  ) {}

  load(): SolvePreferencesV2 {
    if (!this.storage) {
      return { ...DEFAULT_SOLVE_PREFERENCES };
    }
    try {
      const raw =
        this.storage.getItem(SOLVE_PREFERENCE_STORAGE_KEY) ??
        this.storage.getItem(LEGACY_SOLVE_PREFERENCE_STORAGE_KEY);
      return raw
        ? normalizeSolvePreferences(JSON.parse(raw) as unknown)
        : { ...DEFAULT_SOLVE_PREFERENCES };
    } catch {
      return { ...DEFAULT_SOLVE_PREFERENCES };
    }
  }

  save(preferences: SolvePreferencesV2): SolvePreferencesV2 {
    const normalized = normalizeSolvePreferences(preferences);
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
