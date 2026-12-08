import { describe, expect, it } from "vitest";
import {
  DEFAULT_SOLVE_PREFERENCES,
  SOLVE_PREFERENCE_STORAGE_KEY,
  SolvePreferenceRepository,
} from "./SolvePreferenceRepository";

class MemoryStorage {
  readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

describe("solve preference persistence", () => {
  it("restores independent mnemonic selections and defaults old or empty choices to all", () => {
    const repository = new SolvePreferenceRepository(new MemoryStorage());
    repository.save({ ...DEFAULT_SOLVE_PREFERENCES, bldMnemonicPractice: { edges: ["G"], corners: ["A"] } });
    expect(repository.load().bldMnemonicPractice).toEqual({ edges: ["G"], corners: ["A"] });
    repository.save({ ...DEFAULT_SOLVE_PREFERENCES, bldMnemonicPractice: { edges: [], corners: ["A"] } });
    expect(repository.load().bldMnemonicPractice).toBeUndefined();
  });
  it("defaults missing or invalid preferences", () => {
    const storage = new MemoryStorage();
    const repository = new SolvePreferenceRepository(storage);

    expect(repository.load()).toEqual(DEFAULT_SOLVE_PREFERENCES);
    storage.values.set(SOLVE_PREFERENCE_STORAGE_KEY, "{broken");
    expect(repository.load()).toEqual(DEFAULT_SOLVE_PREFERENCES);
    storage.values.set(
      SOLVE_PREFERENCE_STORAGE_KEY,
      JSON.stringify({ method: "unsupported", inputMode: "touch" }),
    );
    expect(repository.load()).toEqual(DEFAULT_SOLVE_PREFERENCES);
  });

  it("persists Roux as the selected method", () => {
    const repository = new SolvePreferenceRepository(new MemoryStorage());
    repository.save({ ...DEFAULT_SOLVE_PREFERENCES, method: "roux" });
    expect(repository.load().method).toBe("roux");
  });

  it("restores the solve controls, including the BLD code length", () => {
    const storage = new MemoryStorage();
    const repository = new SolvePreferenceRepository(storage);

    repository.save({
      version: 3,
      method: "bld",
      inputMode: "bluetooth",
      bldFilter: "corners-solved",
      bldCodeLengthLimit: 13,
      bldRecommendationMode: "adaptive",
      bldAdaptiveFormulaWeight: 70,
    });

    expect(repository.load()).toEqual({
      version: 3,
      method: "bld",
      inputMode: "bluetooth",
      bldFilter: "corners-solved",
      bldCodeLengthLimit: 13,
      bldRecommendationMode: "adaptive",
      bldAdaptiveFormulaWeight: 70,
    });
  });

  it("keeps the default Adaptive ratio implicit and rejects invalid weights", () => {
    const repository = new SolvePreferenceRepository(new MemoryStorage());

    expect(repository.save({
      ...DEFAULT_SOLVE_PREFERENCES,
      bldAdaptiveFormulaWeight: 50,
    })).not.toHaveProperty("bldAdaptiveFormulaWeight");
    expect(repository.save({
      ...DEFAULT_SOLVE_PREFERENCES,
      bldAdaptiveFormulaWeight: 101,
    })).not.toHaveProperty("bldAdaptiveFormulaWeight");
  });

  it("clamps exact mnemonic practice length to the selected orbit", () => {
    const repository = new SolvePreferenceRepository(new MemoryStorage());
    expect(repository.save({
      ...DEFAULT_SOLVE_PREFERENCES,
      method: "bld",
      bldFilter: "edges-solved",
      bldCodeLengthLimit: 8,
      bldMnemonicPractice: { edges: ["G"], corners: ["A"] },
    }).bldCodeLengthLimit).toBe(5);
    expect(repository.save({
      ...DEFAULT_SOLVE_PREFERENCES,
      method: "bld",
      bldFilter: "corners-solved",
      bldCodeLengthLimit: 13,
      bldMnemonicPractice: { edges: ["G"], corners: ["A"] },
    }).bldCodeLengthLimit).toBe(8);
  });

  it("migrates v1 preferences with no code length limit", () => {
    const storage = new MemoryStorage();
    storage.values.set(
      "cube-pulse.solve-preferences.v1",
      JSON.stringify({
        version: 1,
        method: "bld",
        inputMode: "keyboard",
        bldFilter: "edges-solved",
      }),
    );

    expect(new SolvePreferenceRepository(storage).load("adaptive")).toEqual({
      version: 3,
      method: "bld",
      inputMode: "keyboard",
      bldFilter: "edges-solved",
      bldCodeLengthLimit: 13,
      bldRecommendationMode: "adaptive",
    });
    expect(new SolvePreferenceRepository(storage).load("random")
      .bldRecommendationMode).toBe("adaptive");
  });

  it("maps the former unlimited sentinel to 13", () => {
    const storage = new MemoryStorage();
    storage.values.set(
      SOLVE_PREFERENCE_STORAGE_KEY,
      JSON.stringify({
        version: 2,
        method: "bld",
        inputMode: "keyboard",
        bldFilter: "none",
        bldCodeLengthLimit: 0,
      }),
    );

    expect(new SolvePreferenceRepository(storage).load().bldCodeLengthLimit)
      .toBe(13);
  });
});
