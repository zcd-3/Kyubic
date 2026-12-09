import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { BldLibraryRepository } from "../bld/BldLibraryRepository";
import { LocalSolveRepository } from "../records/LocalSolveRepository";
import { IDBObjectStore } from "fake-indexeddb";
import type { FormulaEntryV1 } from "../bld/bldLibraryTypes";
import type { BldKnowledgeCardV1 } from "../bld/bldMemory";
import { DEFAULT_APP_SETTINGS } from "../settings/appSettings";
import { DEFAULT_SOLVE_PREFERENCES } from "../solve/SolvePreferenceRepository";
import { createHistoryGroupData } from "../history/historyGroupData";
import type { SolveRecord } from "../types/records";
import {
  BldRecentTrainingContextRepository,
  createLocalDataBackup,
  parseLocalDataBackup,
  RECENT_BLD_CONTEXT_STORAGE_KEY,
  restoreLocalDataBackup,
} from "./localDataBackup";

class MemoryStorage {
  readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
  removeItem(key: string): void { this.values.delete(key); }
}

const formula: FormulaEntryV1 = {
  version: 1,
  type: "edge",
  buffer: "UF",
  hardCode: ["UR", "UB"],
  algorithm: "R U R'",
  commutator: "[R, U]",
};

const card: BldKnowledgeCardV1 = {
  version: 1,
  id: "mnemonic:AB",
  itemType: "mnemonic",
  itemKey: "AB",
  familiarity: 0.4,
  exposureCount: 2,
  issueCount: 1,
  lastSeenAt: 100,
  lastIssueAt: 90,
};

function record(id: string, group: 1 | 2 | 3 | 4 | 5): SolveRecord {
  return {
    id,
    group,
    method: "cfop",
    analysisVersion: 2,
    input: {
      mode: "keyboard",
      source: "keyboard",
      timingSource: "host",
      droppedPacketCount: 0,
    },
    scramble: "R",
    solutionAlg: "R'",
    inspectionMs: 0,
    durationMs: 1000,
    pauseDurationMs: 0,
    pauseThresholdMs: 600,
    totalInspectMs: 0,
    totalExecuteMs: 1000,
    totalSessionMs: 1000,
    timingEstimateVersion: 1,
    pauses: [],
    moves: [{ index: 0, move: "R'", tMs: 1000 }],
    steps: [],
    diagnostics: [],
    completedAt: "2026-09-17T00:00:00.000Z",
  };
}

function backup() {
  const exportedAt = "2026-09-17T00:00:00.000Z";
  return createLocalDataBackup({
    formulas: [formula],
    mnemonics: [{ version: 2, code: "AB", word: "苹果" }],
    knowledgeCards: [card],
    settings: structuredClone(DEFAULT_APP_SETTINGS),
    solvePreferences: { ...DEFAULT_SOLVE_PREFERENCES },
    recentBldTrainingCardIds: [
      ["mnemonic:AB", "formula:edge|UF|UR|UB"],
    ],
    historyGroups: ([1, 2, 3, 4, 5] as const).map((group) =>
      createHistoryGroupData(
        group,
        group === 3 ? [record("solve-3", 3)] : [],
        exportedAt,
      )
    ),
  }, exportedAt);
}

describe("local data backup", () => {
  it("restores exact raw settings and absent keys after a database failure", async () => {
    const storage = new MemoryStorage();
    storage.values.set("cube-pulse.settings.v8", "  original raw settings  ");
    const before = new Map(storage.values);
    await expect(restoreLocalDataBackup(backup(), async () => { throw new Error("database failed"); }, storage))
      .rejects.toThrow("database failed");
    expect(storage.values).toEqual(before);
  });

  it("continues restoring other keys when one rollback fails", async () => {
    const storage = new MemoryStorage();
    const remove = vi.spyOn(storage, "removeItem").mockImplementation((key) => {
      if (key === RECENT_BLD_CONTEXT_STORAGE_KEY) throw new Error("denied");
      storage.values.delete(key);
    });
    await expect(restoreLocalDataBackup(backup(), async () => { throw new Error("database failed"); }, storage))
      .rejects.toThrow("部分设置未能恢复");
    expect(remove).toHaveBeenCalledTimes(3);
    expect(storage.values.has("cube-pulse.settings.v8")).toBe(false);
    expect(storage.values.has("cube-pulse.solve-preferences.v3")).toBe(false);
  });

  it.each(["throw", "abort"])("aborts all four stores if history fails after library writes: %s", async (failure) => {
    const factory = new IDBFactory();
    const name = "atomic-full-backup";
    const library = new BldLibraryRepository(factory, name);
    const history = new LocalSolveRepository(factory, name);
    await library.saveMnemonic({ version: 2, code: "AB", word: "原词" });
    await history.save(record("original", 1));
    const put = IDBObjectStore.prototype.put;
    const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === "solve-records" && failure === "throw") throw new Error("history write failed");
      const request = put.apply(this, args);
      if (this.name === "solve-records") request.addEventListener("success", () => this.transaction.abort());
      return request;
    });
    const data = backup().data;
    await expect(library.replaceBackupData(data.formulas, data.mnemonics, data.knowledgeCards, data.historyGroups.flatMap((group) => group.records)))
      .rejects.toThrow(/history write failed|已中止/);
    spy.mockRestore();
    expect(await library.listFormulas()).toEqual([]);
    expect(await library.listMnemonics()).toMatchObject([{ word: "原词" }]);
    expect(await library.listKnowledgeCards()).toEqual([]);
    expect(await history.list()).toMatchObject([{ id: "original" }]);
  });

  it.each([0, 1, 2])("does not change the database when settings write %i fails", async (failedIndex) => {
    const storage = new MemoryStorage();
    const keys = ["cube-pulse.settings.v8", "cube-pulse.solve-preferences.v3", RECENT_BLD_CONTEXT_STORAGE_KEY];
    keys.forEach((key) => storage.values.set(key, "original"));
    const before = new Map(storage.values);
    vi.spyOn(storage, "setItem").mockImplementation((key, value) => {
      if (key === keys[failedIndex]) throw new Error("quota");
      storage.values.set(key, value);
    });
    const replace = vi.fn(async () => {});
    await expect(restoreLocalDataBackup(backup(), replace, storage)).rejects.toThrow("quota");
    expect(replace).not.toHaveBeenCalled();
    expect(storage.values).toEqual(before);
  });

  it("replaces V2 history in the library transaction and preserves it for V1", async () => {
    const factory = new IDBFactory();
    const library = new BldLibraryRepository(factory, "restore-versions");
    const history = new LocalSolveRepository(factory, "restore-versions");
    await history.save(record("old", 1));
    const data = backup().data;
    await library.replaceBackupData(data.formulas, data.mnemonics, data.knowledgeCards);
    expect(await history.list()).toMatchObject([{ id: "old" }]);
    await library.replaceBackupData(data.formulas, data.mnemonics, data.knowledgeCards,
      data.historyGroups.flatMap((group) => group.records));
    expect(await history.list()).toMatchObject([{ id: "solve-3", group: 3 }]);
  });
  it("round-trips the complete V2 backup with groups 1–5", () => {
    const value = backup();
    value.data.solvePreferences.bldAdaptiveFormulaWeight = 70;
    expect(parseLocalDataBackup(JSON.parse(JSON.stringify(value)))).toEqual(
      value,
    );
  });

  it("keeps importing V1 backups without replacing history", () => {
    const value = backup();
    const { historyGroups: _historyGroups, ...data } = value.data;
    const legacy = { ...value, version: 1, data };
    expect(parseLocalDataBackup(JSON.parse(JSON.stringify(legacy)))).toEqual(
      legacy,
    );
  });

  it("requires all five history groups and rejects duplicate record IDs", () => {
    const missing = backup();
    missing.data.historyGroups.pop();
    expect(() => parseLocalDataBackup(missing)).toThrow(/1–5 组历史记录/);

    const duplicate = backup();
    duplicate.data.historyGroups[1] = createHistoryGroupData(
      2,
      [record("solve-3", 2)],
      duplicate.exportedAt,
    );
    expect(() => parseLocalDataBackup(duplicate)).toThrow(/重复 ID/);
  });

  it("round-trips separate mnemonic practice selections and rejects empty selections", () => {
    const value = backup();
    value.data.solvePreferences.bldMnemonicPractice = { edges: ["G"], corners: ["A"] };
    expect(parseLocalDataBackup(JSON.parse(JSON.stringify(value)))).toEqual(value);
    value.data.solvePreferences.bldMnemonicPractice.edges = [];
    expect(() => parseLocalDataBackup(value)).toThrow(/求解偏好无效/);
  });

  it("preserves the gyro preference and fills only an omitted value in older backups", () => {
    const value = backup();
    value.data.settings.display.gyroFollowEnabled = false;
    expect(parseLocalDataBackup(value).data.settings.display.gyroFollowEnabled).toBe(false);

    Reflect.deleteProperty(value.data.settings.display, "gyroFollowEnabled");
    expect(parseLocalDataBackup(value).data.settings.display.gyroFollowEnabled).toBe(true);

    Object.assign(value.data.settings.display, { gyroFollowEnabled: "false" });
    expect(() => parseLocalDataBackup(value)).toThrow(/应用设置无效/);
  });

  it("round-trips manual timing settings and fills them for older backups", () => {
    const value = backup();
    value.data.settings.manualTimer = { enabled: true, key: "Enter" };
    expect(parseLocalDataBackup(value).data.settings.manualTimer).toEqual(
      value.data.settings.manualTimer,
    );

    value.data.settings.manualTimer.key = "R";
    expect(() => parseLocalDataBackup(value)).toThrow(/应用设置无效/);

    Reflect.deleteProperty(value.data.settings, "manualTimer");
    Reflect.deleteProperty(value.data.settings.display, "gyroFollowEnabled");
    expect(parseLocalDataBackup(value).data.settings).toMatchObject({
      manualTimer: { enabled: false, key: "Space" },
      display: { gyroFollowEnabled: true },
    });
  });

  it("rejects the whole backup when any nested value is invalid", () => {
    const value = backup() as unknown as {
      data: { settings: { display: { manualScrambleButton: unknown } } };
    };
    value.data.settings.display.manualScrambleButton = "yes";
    expect(() => parseLocalDataBackup(value)).toThrow(/应用设置无效/);

    const duplicate = backup();
    duplicate.data.mnemonics.push(duplicate.data.mnemonics[0]);
    expect(() => parseLocalDataBackup(duplicate)).toThrow(/重复项/);
  });

  it("persists at most five recent BLD training contexts", () => {
    const storage = new MemoryStorage();
    const repository = new BldRecentTrainingContextRepository(storage);
    const context = [["mnemonic:AB"], ["mnemonic:CD"]];
    expect(repository.save(context)).toEqual(context);
    expect(new BldRecentTrainingContextRepository(storage).load()).toEqual(
      context,
    );
    expect(() => repository.save(Array.from(
      { length: 6 },
      () => ["mnemonic:AB"],
    ))).toThrow(/无法保存/);
    expect(storage.getItem(RECENT_BLD_CONTEXT_STORAGE_KEY)).toBe(
      JSON.stringify(context),
    );
  });

  it("atomically replaces all three IndexedDB BLD stores", async () => {
    const repository = new BldLibraryRepository(
      new IDBFactory(),
      "local-backup-replace",
    );
    await repository.importFormulas([formula]);
    await repository.importMnemonics([
      { version: 2, code: "ZZ", word: "旧词" },
    ]);
    await repository.saveKnowledgeCards([card]);

    const replacementFormula: FormulaEntryV1 = {
      ...formula,
      hardCode: ["UL", "UB"],
      algorithm: "L U L'",
    };
    await repository.replaceBackupData(
      [replacementFormula],
      [{ version: 2, code: "CD", word: "词语" }],
      [],
    );
    expect(await repository.listFormulas()).toEqual([replacementFormula]);
    expect(await repository.listMnemonics()).toEqual([
      { version: 2, code: "CD", word: "词语" },
    ]);
    expect(await repository.listKnowledgeCards()).toEqual([]);

    await expect(repository.replaceBackupData(
      [{ ...replacementFormula, version: 2 } as unknown as FormulaEntryV1],
      [],
      [],
    )).rejects.toThrow(/数据无效/);
    expect(await repository.listFormulas()).toEqual([replacementFormula]);
    expect(await repository.listMnemonics()).toHaveLength(1);
  });
});
