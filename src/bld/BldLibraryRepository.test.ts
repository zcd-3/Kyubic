import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { BldLibraryRepository } from "./BldLibraryRepository";
import {
  BLD_FORMULA_STORE,
  BLD_KNOWLEDGE_CARD_STORE,
} from "../storage/localDatabase";
import {
  formatPinyin,
  formulaKey,
  normalizeFormulaEntry,
  normalizeMnemonicEntry,
  type FormulaEntryV1,
} from "./bldLibraryTypes";

function formula(secondTarget = "UL"): FormulaEntryV1 {
  return {
    version: 1,
    type: "edge",
    buffer: "UF",
    hardCode: ["UR", secondTarget as "UL"],
    algorithm: "R U R' U'",
    commutator: "[R, U]",
  };
}

describe("BldLibraryRepository", () => {
  it("persists formulas and mnemonics in separate stores", async () => {
    const factory = new IDBFactory();
    const databaseName = "bld-libraries";
    const first = new BldLibraryRepository(factory, databaseName);
    await first.saveFormula(formula());
    await first.saveMnemonic({
      version: 2,
      code: "AB",
      word: "苹果",
      initialPronunciation: { pinyin: "ping", tone: 2 },
    });

    const restored = new BldLibraryRepository(factory, databaseName);
    expect(await restored.listFormulas()).toEqual([formula()]);
    expect(await restored.listMnemonics()).toEqual([
      {
        version: 2,
        code: "AB",
        word: "苹果",
        initialPronunciation: { pinyin: "ping", tone: 2 },
      },
    ]);
  });

  it("rejects duplicate creates and atomically changes an edit key", async () => {
    const repository = new BldLibraryRepository(
      new IDBFactory(),
      "bld-library-edits",
    );
    const original = formula();
    await repository.saveFormula(original);
    await expect(repository.saveFormula(original)).rejects.toThrow(/已有公式/);

    const edited = formula("UB");
    await repository.saveFormula(edited, formulaKey(original));
    expect(await repository.listFormulas()).toEqual([edited]);
  });

  it("imports by replacing matching natural keys", async () => {
    const repository = new BldLibraryRepository(
      new IDBFactory(),
      "bld-library-import",
    );
    await repository.saveMnemonic({ version: 2, code: "AB", word: "旧词" });
    await repository.importMnemonics([
      { version: 2, code: "AB", word: "新词" },
      { version: 2, code: "CD", word: "测试" },
    ]);

    expect(await repository.listMnemonics()).toEqual(
      expect.arrayContaining([
        { version: 2, code: "AB", word: "新词" },
        { version: 2, code: "CD", word: "测试" },
      ]),
    );
  });

  it("refreshes a stored commutator from its formula", async () => {
    const repository = new BldLibraryRepository(
      new IDBFactory(),
      "bld-formula-commutator-refresh",
    );
    await repository.saveFormula({
      version: 1,
      type: "corner",
      buffer: "UFR",
      hardCode: ["UBL", "DRF"],
      algorithm: "R' D' R U' R' D R U' R' D' R U2 R' D R",
      commutator: "R' U' D':[R' D R,U']",
    });

    expect(await repository.listFormulas()).toEqual([{
      version: 1,
      type: "corner",
      buffer: "UFR",
      hardCode: ["UBL", "DRF"],
      algorithm: "R' D' R U' R' D R U' R' D' R U2 R' D R",
      commutator: "R' D' R U':[R' D R,U']",
    }]);
  });

  it("atomically replaces the complete mnemonic library", async () => {
    const repository = new BldLibraryRepository(
      new IDBFactory(),
      "bld-library-replace",
    );
    await repository.importMnemonics([
      { version: 2, code: "AA", word: "旧词" },
      { version: 2, code: "BB", word: "将被删除" },
    ]);

    const saved = await repository.replaceMnemonics([
      { version: 2, code: "AA", word: "新词" },
      { version: 2, code: "CC", word: "新增" },
    ]);

    expect(saved).toEqual([
      { version: 2, code: "AA", word: "新词" },
      { version: 2, code: "CC", word: "新增" },
    ]);
    expect(await repository.listMnemonics()).toEqual(expect.arrayContaining(saved));
    expect(await repository.listMnemonics()).toHaveLength(2);
    await expect(
      repository.replaceMnemonics([
        { version: 2, code: "AA", word: "重复一" },
        { version: 2, code: "AA", word: "重复二" },
      ]),
    ).rejects.toThrow(/重复 code/);
    await expect(
      repository.replaceMnemonics([{
        version: 2,
        code: "DD",
        word: "无效",
        initialPronunciation: { pinyin: "lǜ", tone: 4 },
      }]),
    ).rejects.toThrow(/数据无效/);
    expect(await repository.listMnemonics()).toHaveLength(2);
  });

  it("saves a settled card batch without applying feedback twice", async () => {
    const repository = new BldLibraryRepository(
      new IDBFactory(),
      "bld-knowledge-card-batch",
    );
    const cards = [{
      version: 1 as const,
      id: "mnemonic:AB",
      itemType: "mnemonic" as const,
      itemKey: "AB",
      familiarity: 0.05,
      exposureCount: 1,
      issueCount: 0,
      lastSeenAt: 10,
      lastIssueAt: null,
    }];

    await repository.saveKnowledgeCards(cards);
    await repository.saveKnowledgeCards(cards);
    expect(await repository.listKnowledgeCards()).toEqual(cards);
  });

  it("keeps the mnemonic knowledge card when pronunciation changes", async () => {
    const repository = new BldLibraryRepository(
      new IDBFactory(),
      "bld-pronunciation-review-card",
    );
    await repository.saveMnemonic({ version: 2, code: "AB", word: "苹果" });
    const cards = [{
      version: 1 as const,
      id: "mnemonic:AB",
      itemType: "mnemonic" as const,
      itemKey: "AB",
      familiarity: 0.05,
      exposureCount: 1,
      issueCount: 0,
      lastSeenAt: 10,
      lastIssueAt: null,
    }];
    await repository.saveKnowledgeCards(cards);
    await repository.saveMnemonic({
      version: 2,
      code: "AB",
      word: "苹果",
      initialPronunciation: { pinyin: "ping", tone: 2 },
    }, "AB");

    expect(await repository.listKnowledgeCards()).toEqual(cards);
  });

  it("drops the legacy FSRS store without importing its values", async () => {
    const factory = new IDBFactory();
    const databaseName = "bld-fsrs-migration";
    const request = factory.open(databaseName, 3);
    request.addEventListener("upgradeneeded", () => {
      request.result.createObjectStore(BLD_FORMULA_STORE);
      request.result.createObjectStore("bld-review-cards");
    });
    const legacyDatabase = await new Promise<IDBDatabase>((resolve, reject) => {
      request.addEventListener("success", () => resolve(request.result));
      request.addEventListener("error", () => reject(request.error));
    });
    const transaction = legacyDatabase.transaction(
      [BLD_FORMULA_STORE, "bld-review-cards"],
      "readwrite",
    );
    transaction.objectStore(BLD_FORMULA_STORE).put(formula(), formulaKey(formula()));
    transaction.objectStore("bld-review-cards").put({
      version: 1,
      id: "mnemonic:AB",
      itemType: "mnemonic",
      itemKey: "AB",
      stability: 999,
      reps: 99,
    }, "mnemonic:AB");
    await new Promise<void>((resolve, reject) => {
      transaction.addEventListener("complete", () => resolve());
      transaction.addEventListener("error", () => reject(transaction.error));
    });
    legacyDatabase.close();

    const repository = new BldLibraryRepository(factory, databaseName);
    expect(await repository.listKnowledgeCards()).toEqual([]);
    expect(await repository.listFormulas()).toEqual([formula()]);

    const currentRequest = factory.open(databaseName, 4);
    const current = await new Promise<IDBDatabase>((resolve, reject) => {
      currentRequest.addEventListener("success", () => resolve(currentRequest.result));
      currentRequest.addEventListener("error", () => reject(currentRequest.error));
    });
    expect(current.objectStoreNames.contains("bld-review-cards")).toBe(false);
    expect(current.objectStoreNames.contains(BLD_KNOWLEDGE_CARD_STORE)).toBe(true);
    current.close();
  });
});

describe("BLD library normalization", () => {
  it("rejects entries from an unknown schema version", () => {
    expect(normalizeFormulaEntry({ ...formula(), version: 2 })).toBeNull();
    expect(
      normalizeMnemonicEntry({ version: 3, code: "AB", word: "苹果" }),
    ).toBeNull();
  });

  it("rejects buffer targets and ignores legacy memoryLevel", () => {
    expect(
      normalizeFormulaEntry({ ...formula(), hardCode: ["UF", "UR"] }),
    ).toBeNull();
    expect(
      normalizeMnemonicEntry({
        version: 1,
        code: "AB",
        word: "词",
        memoryLevel: -1,
      }),
    ).toEqual({ version: 2, code: "AB", word: "词" });
  });

  it("normalizes mnemonic code and whitespace", () => {
    expect(
      normalizeMnemonicEntry({
        version: 1,
        code: " a b ",
        word: "  苹果  ",
        memoryLevel: 9,
      }),
    ).toEqual({ version: 2, code: "AB", word: "苹果" });
  });

  it("validates V2 pronunciation and formats tone marks", () => {
    expect(normalizeMnemonicEntry({
      version: 2,
      code: "AB",
      word: "旧记录",
    })).toEqual({ version: 2, code: "AB", word: "旧记录" });
    expect(normalizeMnemonicEntry({
      version: 2,
      code: "AB",
      word: "苹果",
      initialPronunciation: { pinyin: " PING ", tone: 2 },
    })).toEqual({
      version: 2,
      code: "AB",
      word: "苹果",
      initialPronunciation: { pinyin: "ping", tone: 2 },
    });
    expect(normalizeMnemonicEntry({
      version: 2,
      code: "AB",
      word: "苹果",
      initialPronunciation: { pinyin: "ping" },
    })).toBeNull();
    expect(formatPinyin("ping", 2)).toBe("píng");
    expect(formatPinyin("lv", 4)).toBe("lǜ");
  });
});
