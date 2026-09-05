import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { BldLibraryRepository } from "./BldLibraryRepository";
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

  it("persists FSRS review cards independently from library content", async () => {
    const factory = new IDBFactory();
    const databaseName = "bld-review-cards";
    const repository = new BldLibraryRepository(factory, databaseName);
    const reviewed = await repository.review(
      "mnemonic",
      "AB",
      "good",
      { requestRetention: 0.9, maximumIntervalDays: 36500 },
      new Date("2026-08-31T00:00:00.000Z"),
    );

    expect(reviewed.card).toMatchObject({
      id: "mnemonic:AB",
      itemType: "mnemonic",
      itemKey: "AB",
      reps: 1,
    });
    expect(
      await new BldLibraryRepository(factory, databaseName).listReviewCards(),
    ).toEqual([reviewed.card]);
  });

  it("keeps the mnemonic review card when pronunciation changes", async () => {
    const repository = new BldLibraryRepository(
      new IDBFactory(),
      "bld-pronunciation-review-card",
    );
    await repository.saveMnemonic({ version: 2, code: "AB", word: "苹果" });
    const reviewed = await repository.review(
      "mnemonic",
      "AB",
      "good",
      { requestRetention: 0.9, maximumIntervalDays: 36500 },
    );
    await repository.saveMnemonic({
      version: 2,
      code: "AB",
      word: "苹果",
      initialPronunciation: { pinyin: "ping", tone: 2 },
    }, "AB");

    expect(await repository.listReviewCards()).toEqual([reviewed.card]);
  });

  it("replaces a rating from the same occurrence without adding a review", async () => {
    const repository = new BldLibraryRepository(
      new IDBFactory(),
      "bld-review-replacement",
    );
    const parameters = {
      requestRetention: 0.9,
      maximumIntervalDays: 36500,
    };
    const reviewedAt = new Date("2026-08-31T00:00:00.000Z");
    const first = await repository.review(
      "mnemonic",
      "AB",
      "again",
      parameters,
      reviewedAt,
      null,
    );
    const replaced = await repository.review(
      "mnemonic",
      "AB",
      "easy",
      parameters,
      reviewedAt,
      first.baseCard,
    );

    expect(first.card.reps).toBe(1);
    expect(replaced.card.reps).toBe(1);
    expect(replaced.card.stability).toBeGreaterThan(first.card.stability);
    expect(await repository.listReviewCards()).toEqual([replaced.card]);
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
