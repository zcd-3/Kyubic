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

  it("restores the last solve method, input mode, and BLD filter", () => {
    const storage = new MemoryStorage();
    const repository = new SolvePreferenceRepository(storage);

    repository.save({
      version: 1,
      method: "bld",
      inputMode: "bluetooth",
      bldFilter: "corners-solved",
    });

    expect(repository.load()).toEqual({
      version: 1,
      method: "bld",
      inputMode: "bluetooth",
      bldFilter: "corners-solved",
    });
  });
});
