import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { BldLibraryRepository } from "./BldLibraryRepository";
import {
  formulaKey,
  normalizeFormulaEntry,
  normalizeMnemonicEntry,
  type FormulaEntryV1,
} from "./bldLibraryTypes";

function formula(
  secondTarget = "UL",
): FormulaEntryV1 {
  return {
    version: 1,
    type: "edge",
    buffer: "UF",
    hardCode: ["UR", secondTarget as "UL"],
    algorithm: "R U R' U'",
    commutator: "[R, U]",
    memoryLevel: 0,
  };
}

describe("BldLibraryRepository", () => {
  it("persists formulas and mnemonics in separate stores", async () => {
    const factory = new IDBFactory();
    const databaseName = "bld-libraries";
    const first = new BldLibraryRepository(factory, databaseName);
    await first.saveFormula(formula());
    await first.saveMnemonic({
      version: 1,
      code: "AB",
      word: "苹果",
      memoryLevel: 0,
    });

    const restored = new BldLibraryRepository(factory, databaseName);
    expect(await restored.listFormulas()).toEqual([formula()]);
    expect(await restored.listMnemonics()).toEqual([
      {
        version: 1,
        code: "AB",
        word: "苹果",
        memoryLevel: 0,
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
    await expect(repository.saveFormula(original)).rejects.toThrow(
      /已有公式/,
    );

    const edited = formula("UB");
    await repository.saveFormula(edited, formulaKey(original));
    expect(await repository.listFormulas()).toEqual([edited]);
  });

  it("imports by replacing matching natural keys", async () => {
    const repository = new BldLibraryRepository(
      new IDBFactory(),
      "bld-library-import",
    );
    await repository.saveMnemonic({
      version: 1,
      code: "AB",
      word: "旧词",
      memoryLevel: 0,
    });
    await repository.importMnemonics([
      { version: 1, code: "AB", word: "新词", memoryLevel: 2 },
      { version: 1, code: "CD", word: "测试", memoryLevel: 0 },
    ]);

    expect(await repository.listMnemonics()).toEqual(
      expect.arrayContaining([
        { version: 1, code: "AB", word: "新词", memoryLevel: 2 },
        { version: 1, code: "CD", word: "测试", memoryLevel: 0 },
      ]),
    );
  });
});

describe("BLD library normalization", () => {
  it("rejects entries from an unknown schema version", () => {
    expect(normalizeFormulaEntry({ ...formula(), version: 2 })).toBeNull();
    expect(
      normalizeMnemonicEntry({
        version: 2,
        code: "AB",
        word: "苹果",
        memoryLevel: 0,
      }),
    ).toBeNull();
  });

  it("rejects buffer targets and invalid memory levels", () => {
    expect(
      normalizeFormulaEntry({
        ...formula(),
        hardCode: ["UF", "UR"],
      }),
    ).toBeNull();
    expect(
      normalizeMnemonicEntry({
        version: 1,
        code: "A",
        word: "词",
        memoryLevel: -1,
      }),
    ).toBeNull();
  });

  it("normalizes mnemonic code and whitespace", () => {
    expect(
      normalizeMnemonicEntry({
        version: 1,
        code: " a b ",
        word: "  苹果  ",
        memoryLevel: 0,
      }),
    ).toEqual({
      version: 1,
      code: "AB",
      word: "苹果",
      memoryLevel: 0,
    });
  });
});
