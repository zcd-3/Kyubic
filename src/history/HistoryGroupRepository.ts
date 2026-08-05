import type { SolveGroup } from "../types/records";

export const HISTORY_GROUP_STORAGE_KEY =
  "cube-pulse.history-group.v1";

type HistoryGroupStorage = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): HistoryGroupStorage | null {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function normalizeHistoryGroup(value: unknown): SolveGroup {
  const group = typeof value === "number" ? value : Number(value);
  return [1, 2, 3, 4, 5].includes(group)
    ? (group as SolveGroup)
    : 1;
}

export class HistoryGroupRepository {
  constructor(
    private readonly storage: HistoryGroupStorage | null =
      browserStorage(),
  ) {}

  load(): SolveGroup {
    if (!this.storage) {
      return 1;
    }
    try {
      return normalizeHistoryGroup(
        this.storage.getItem(HISTORY_GROUP_STORAGE_KEY),
      );
    } catch {
      return 1;
    }
  }

  save(group: SolveGroup): SolveGroup {
    const normalized = normalizeHistoryGroup(group);
    try {
      this.storage?.setItem(
        HISTORY_GROUP_STORAGE_KEY,
        String(normalized),
      );
    } catch {
      // Keep group selection usable when browser storage is unavailable.
    }
    return normalized;
  }
}
