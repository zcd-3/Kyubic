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
  it("defaults missing or invalid preferences", () => {
    const storage = new MemoryStorage();
    const repository = new SolvePreferenceRepository(storage);

    expect(repository.load()).toEqual(DEFAULT_SOLVE_PREFERENCES);
    storage.values.set(SOLVE_PREFERENCE_STORAGE_KEY, "{broken");
    expect(repository.load()).toEqual(DEFAULT_SOLVE_PREFERENCES);
    storage.values.set(
      SOLVE_PREFERENCE_STORAGE_KEY,
      JSON.stringify({ method: "roux", inputMode: "touch" }),
    );
    expect(repository.load()).toEqual(DEFAULT_SOLVE_PREFERENCES);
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
    });

    expect(repository.load()).toEqual({
      version: 3,
      method: "bld",
      inputMode: "bluetooth",
      bldFilter: "corners-solved",
      bldCodeLengthLimit: 13,
      bldRecommendationMode: "adaptive",
    });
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
