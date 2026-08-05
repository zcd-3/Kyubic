import { describe, expect, it } from "vitest";
import {
  HISTORY_GROUP_STORAGE_KEY,
  HistoryGroupRepository,
} from "./HistoryGroupRepository";

class MemoryStorage {
  readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

describe("history group persistence", () => {
  it("uses group 1 when no valid saved group exists", () => {
    const storage = new MemoryStorage();
    const repository = new HistoryGroupRepository(storage);

    expect(repository.load()).toBe(1);
    storage.values.set(HISTORY_GROUP_STORAGE_KEY, "9");
    expect(repository.load()).toBe(1);
    storage.values.set(HISTORY_GROUP_STORAGE_KEY, "broken");
    expect(repository.load()).toBe(1);
  });

  it.each([1, 2, 3, 4, 5] as const)(
    "restores saved group %s",
    (group) => {
      const storage = new MemoryStorage();
      const repository = new HistoryGroupRepository(storage);

      expect(repository.save(group)).toBe(group);
      expect(repository.load()).toBe(group);
    },
  );
});
