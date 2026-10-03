import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { BldLibraryRepository } from "../bld/BldLibraryRepository";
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
} from "./localDataBackup";

class MemoryStorage {
  readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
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
