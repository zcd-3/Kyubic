import {
  normalizeFormulaEntry,
  normalizeMnemonicEntry,
  type FormulaEntryV1,
  type MnemonicEntryV2,
} from "../bld/bldLibraryTypes";
import {
  normalizeBldKnowledgeCard,
  type BldKnowledgeCardV1,
} from "../bld/bldMemory";
import {
  APP_SETTINGS_STORAGE_KEY,
  normalizeAppSettings,
  type AppSettingsV8,
} from "../settings/appSettings";
import {
  SOLVE_PREFERENCE_STORAGE_KEY,
  normalizeSolvePreferences,
  type SolvePreferencesV3,
} from "../solve/SolvePreferenceRepository";
import {
  createHistoryGroupData,
  parseHistoryGroupData,
  type HistoryGroupDataV1,
} from "../history/historyGroupData";

export const RECENT_BLD_CONTEXT_STORAGE_KEY =
  "cube-pulse.bld-recent-training.v1";

export interface LocalDataBackupV1 {
  schema: "kyubic.local-data";
  version: 1;
  exportedAt: string;
  data: {
    formulas: FormulaEntryV1[];
    mnemonics: MnemonicEntryV2[];
    knowledgeCards: BldKnowledgeCardV1[];
    settings: AppSettingsV8;
    solvePreferences: SolvePreferencesV3;
    recentBldTrainingCardIds: string[][];
  };
}

export interface LocalDataBackupV2 {
  schema: "kyubic.local-data";
  version: 2;
  exportedAt: string;
  data: LocalDataBackupV1["data"] & {
    historyGroups: HistoryGroupDataV1[];
  };
}

export type LocalDataBackup = LocalDataBackupV1 | LocalDataBackupV2;

/** The IndexedDB callback must replace all requested stores in one transaction. */
export async function restoreLocalDataBackup(
  backup: LocalDataBackup,
  replaceDatabase: () => Promise<void>,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null = browserStorage(),
): Promise<void> {
  if (!storage) throw new Error("当前浏览器无法恢复设置");
  const entries = [
    [APP_SETTINGS_STORAGE_KEY, backup.data.settings],
    [SOLVE_PREFERENCE_STORAGE_KEY, backup.data.solvePreferences],
    [RECENT_BLD_CONTEXT_STORAGE_KEY, backup.data.recentBldTrainingCardIds],
  ] as const;
  const previous = entries.map(([key]) => storage.getItem(key));
  let written = 0;
  try {
    for (const [key, value] of entries) {
      storage.setItem(key, JSON.stringify(value));
      written += 1;
    }
    await replaceDatabase();
  } catch (error) {
    const failures: unknown[] = [];
    for (let index = written - 1; index >= 0; index -= 1) {
      try {
        const key = entries[index][0];
        const value = previous[index];
        if (value === null) storage.removeItem(key);
        else storage.setItem(key, value);
      } catch (rollbackError) {
        failures.push(rollbackError);
      }
    }
    if (failures.length > 0) {
      throw new AggregateError([error, ...failures], "导入失败，部分设置未能恢复；请保留备份并重试");
    }
    throw error;
  }
}

type BackupStorage = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function isJsonEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) => isJsonEqual(value, right[index]));
  }
  if (!left || !right || typeof left !== "object" || typeof right !== "object") {
    return false;
  }
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord).sort();
  const rightKeys = Object.keys(rightRecord).sort();
  return leftKeys.length === rightKeys.length &&
    leftKeys.every((key, index) =>
      key === rightKeys[index] &&
      isJsonEqual(leftRecord[key], rightRecord[key])
    );
}

function normalizeRecentBldTrainingCardIds(value: unknown): string[][] | null {
  if (!Array.isArray(value) || value.length > 5) {
    return null;
  }
  const result: string[][] = [];
  for (const solve of value) {
    if (!Array.isArray(solve) || solve.some((id) =>
      typeof id !== "string" ||
      !(
        /^mnemonic:[A-Z]{2}$/.test(id) ||
        /^formula:(edge|corner)\|[A-Z]+\|[A-Z]+\|[A-Z]+$/.test(id)
      )
    )) {
      return null;
    }
    if (new Set(solve).size !== solve.length) {
      return null;
    }
    result.push([...solve]);
  }
  return result;
}

function normalizeUnique<T>(
  value: unknown,
  normalize: (item: unknown) => T | null,
  key: (item: T) => string,
): T[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const normalized = value.map(normalize);
  if (normalized.some((item) => item === null)) {
    return null;
  }
  const items = normalized as T[];
  return new Set(items.map(key)).size === items.length ? items : null;
}

export function createLocalDataBackup(
  data: LocalDataBackupV2["data"],
  exportedAt = new Date().toISOString(),
): LocalDataBackupV2 {
  return structuredClone({
    schema: "kyubic.local-data",
    version: 2,
    exportedAt,
    data,
  });
}

function normalizeHistoryGroups(value: unknown): HistoryGroupDataV1[] | null {
  if (!Array.isArray(value) || value.length !== 5) {
    return null;
  }
  const result: HistoryGroupDataV1[] = [];
  const recordIds = new Set<string>();
  for (const group of [1, 2, 3, 4, 5] as const) {
    const item = value.find((candidate) =>
      candidate && typeof candidate === "object" &&
      (candidate as { group?: unknown }).group === group
    );
    if (
      !item ||
      typeof (item as { exportedAt?: unknown }).exportedAt !== "string" ||
      Number.isNaN(Date.parse((item as { exportedAt: string }).exportedAt))
    ) {
      return null;
    }
    try {
      const records = parseHistoryGroupData(item, group);
      if (records.some((record) => recordIds.has(record.id))) {
        return null;
      }
      records.forEach((record) => recordIds.add(record.id));
      result.push(createHistoryGroupData(
        group,
        records,
        (item as { exportedAt: string }).exportedAt,
      ));
    } catch {
      return null;
    }
  }
  return result;
}

export function parseLocalDataBackup(value: unknown): LocalDataBackup {
  if (!value || typeof value !== "object") {
    throw new Error("备份文件不是有效对象");
  }
  const candidate = value as {
    schema?: unknown;
    version?: unknown;
    exportedAt?: unknown;
    data?: unknown;
  };
  if (
    candidate.schema !== "kyubic.local-data" ||
    (candidate.version !== 1 && candidate.version !== 2)
  ) {
    throw new Error("备份 schema 或版本不受支持");
  }
  if (
    typeof candidate.exportedAt !== "string" ||
    Number.isNaN(Date.parse(candidate.exportedAt))
  ) {
    throw new Error("备份导出时间无效");
  }
  const data = candidate.data as Partial<LocalDataBackupV2["data"]> | undefined;
  const formulas = normalizeUnique(
    data?.formulas,
    normalizeFormulaEntry,
    (entry) => [entry.type, entry.buffer, ...entry.hardCode].join("|"),
  );
  const mnemonics = normalizeUnique(
    data?.mnemonics,
    normalizeMnemonicEntry,
    (entry) => entry.code,
  );
  const knowledgeCards = normalizeUnique(
    data?.knowledgeCards,
    normalizeBldKnowledgeCard,
    (card) => card.id,
  );
  const recentBldTrainingCardIds = normalizeRecentBldTrainingCardIds(
    data?.recentBldTrainingCardIds,
  );
  if (!formulas || !mnemonics || !knowledgeCards || !recentBldTrainingCardIds) {
    throw new Error("备份中的 BLD 数据无效或包含重复项");
  }
  if (!data || data.settings?.version !== 8) {
    throw new Error("备份中的应用设置无效");
  }
  const settings = normalizeAppSettings(data.settings);
  // Earlier V8 backups can omit preferences added since the version was introduced.
  const expectedSettings = { ...settings, display: { ...settings.display } };
  if (!Object.hasOwn(data.settings, "manualTimer")) {
    Reflect.deleteProperty(expectedSettings, "manualTimer");
  }
  if (!Object.hasOwn(data.settings.display ?? {}, "gyroFollowEnabled")) {
    Reflect.deleteProperty(expectedSettings.display, "gyroFollowEnabled");
  }
  if (!isJsonEqual(data.settings, expectedSettings)) {
    throw new Error("备份中的应用设置无效");
  }
  if (data.solvePreferences?.version !== 3) {
    throw new Error("备份中的求解偏好无效");
  }
  const solvePreferences = normalizeSolvePreferences(
    data.solvePreferences,
    data.solvePreferences.bldRecommendationMode,
  );
  if (!isJsonEqual(data.solvePreferences, solvePreferences)) {
    throw new Error("备份中的求解偏好无效");
  }
  const commonData: LocalDataBackupV1["data"] = {
    formulas,
    mnemonics,
    knowledgeCards,
    settings,
    solvePreferences,
    recentBldTrainingCardIds,
  };
  const historyGroups = candidate.version === 2
    ? normalizeHistoryGroups(data?.historyGroups)
    : null;
  if (candidate.version === 2 && !historyGroups) {
    throw new Error("备份中的 1–5 组历史记录无效或包含重复 ID");
  }
  const backup: LocalDataBackup = candidate.version === 2
    ? createLocalDataBackup(
      { ...commonData, historyGroups: historyGroups! },
      candidate.exportedAt,
    )
    : structuredClone({
      schema: "kyubic.local-data",
      version: 1,
      exportedAt: candidate.exportedAt,
      data: commonData,
    });
  if (!isJsonEqual(value, {
    ...backup,
    data: { ...backup.data, settings: expectedSettings },
  })) {
    throw new Error("备份结构包含缺失或未知字段");
  }
  return backup;
}

export class BldRecentTrainingContextRepository {
  constructor(
    private readonly storage: BackupStorage | null = browserStorage(),
  ) {}

  load(): string[][] | null {
    if (!this.storage) {
      return null;
    }
    try {
      const raw = this.storage.getItem(RECENT_BLD_CONTEXT_STORAGE_KEY);
      return raw
        ? normalizeRecentBldTrainingCardIds(JSON.parse(raw) as unknown)
        : null;
    } catch {
      return null;
    }
  }

  save(context: readonly (readonly string[])[]): string[][] {
    const normalized = normalizeRecentBldTrainingCardIds(context);
    if (!normalized || !this.storage) {
      throw new Error("无法保存最近 BLD 训练上下文");
    }
    this.storage.setItem(
      RECENT_BLD_CONTEXT_STORAGE_KEY,
      JSON.stringify(normalized),
    );
    return normalized;
  }
}
