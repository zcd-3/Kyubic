import {
  BLD_FORMULA_STORE,
  BLD_KNOWLEDGE_CARD_STORE,
  BLD_MNEMONIC_STORE,
  SOLVE_RECORD_STORE,
  LOCAL_DATABASE_NAME,
  openLocalDatabase,
  requestResult,
  transactionComplete,
} from "../storage/localDatabase";
import {
  formulaKey,
  normalizeFormulaEntry,
  normalizeMnemonicEntry,
  type FormulaEntryV1,
  type MnemonicEntryV2,
} from "./bldLibraryTypes";
import {
  normalizeBldKnowledgeCard,
  type BldKnowledgeCardV1,
} from "./bldMemory";
import { formulaTextToCommutator } from "./bldAlgorithmNotation";
import type { SolveRecord } from "../types/records";
import { isValidSolveRecord } from "../records/validateSolveRecord";

export class BldLibraryRepository {
  private databasePromise: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly factory: IDBFactory = globalThis.indexedDB,
    private readonly databaseName = LOCAL_DATABASE_NAME,
  ) {}

  private openDatabase(): Promise<IDBDatabase> {
    if (!this.databasePromise) {
      this.databasePromise = openLocalDatabase(
        this.factory,
        this.databaseName,
      ).catch((error: unknown) => {
        this.databasePromise = null;
        throw error;
      });
    }
    return this.databasePromise;
  }

  async listFormulas(): Promise<FormulaEntryV1[]> {
    const database = await this.openDatabase();
    const values = await requestResult(
      database
        .transaction(BLD_FORMULA_STORE, "readonly")
        .objectStore(BLD_FORMULA_STORE)
        .getAll(),
    );
    return values
      .map(normalizeFormulaEntry)
      .filter((entry): entry is FormulaEntryV1 => entry !== null)
      .map((entry) => {
        const inferred = formulaTextToCommutator(entry.algorithm);
        return structuredClone({
          ...entry,
          commutator: inferred &&
              inferred.replaceAll(" ", "") !== entry.commutator.replaceAll(" ", "")
            ? inferred
            : entry.commutator,
        });
      });
  }

  async listMnemonics(): Promise<MnemonicEntryV2[]> {
    const database = await this.openDatabase();
    const values = await requestResult(
      database
        .transaction(BLD_MNEMONIC_STORE, "readonly")
        .objectStore(BLD_MNEMONIC_STORE)
        .getAll(),
    );
    return values
      .map(normalizeMnemonicEntry)
      .filter((entry): entry is MnemonicEntryV2 => entry !== null)
      .map((entry) => structuredClone(entry));
  }

  async listKnowledgeCards(): Promise<BldKnowledgeCardV1[]> {
    const database = await this.openDatabase();
    const values = await requestResult(
      database
        .transaction(BLD_KNOWLEDGE_CARD_STORE, "readonly")
        .objectStore(BLD_KNOWLEDGE_CARD_STORE)
        .getAll(),
    );
    return values
      .map(normalizeBldKnowledgeCard)
      .filter((card): card is BldKnowledgeCardV1 => card !== null)
      .map((card) => structuredClone(card));
  }

  async saveKnowledgeCards(
    cards: readonly BldKnowledgeCardV1[],
  ): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction(
      BLD_KNOWLEDGE_CARD_STORE,
      "readwrite",
    );
    const completion = transactionComplete(transaction);
    const store = transaction.objectStore(BLD_KNOWLEDGE_CARD_STORE);
    for (const value of cards) {
      const card = normalizeBldKnowledgeCard(value);
      if (!card) {
        transaction.abort();
        await completion.catch(() => undefined);
        throw new Error("BLD 熟悉度数据无效");
      }
      store.put(structuredClone(card), card.id);
    }
    await completion;
  }

  async replaceBackupData(
    formulas: readonly FormulaEntryV1[],
    mnemonics: readonly MnemonicEntryV2[],
    cards: readonly BldKnowledgeCardV1[],
    records?: readonly SolveRecord[],
  ): Promise<void> {
    const normalizedFormulas = formulas.map(normalizeFormulaEntry);
    const normalizedMnemonics = mnemonics.map(normalizeMnemonicEntry);
    const normalizedCards = cards.map(normalizeBldKnowledgeCard);
    if (
      normalizedFormulas.some((entry) => entry === null) ||
      normalizedMnemonics.some((entry) => entry === null) ||
      normalizedCards.some((card) => card === null)
    ) {
      throw new Error("备份中的 BLD 数据无效");
    }
    const preparedFormulas = normalizedFormulas as FormulaEntryV1[];
    const preparedMnemonics = normalizedMnemonics as MnemonicEntryV2[];
    const preparedCards = normalizedCards as BldKnowledgeCardV1[];
    if (records && (!records.every(isValidSolveRecord) || new Set(records.map((record) => record.id)).size !== records.length)) {
      throw new Error("备份中的历史记录无效");
    }
    if (
      new Set(preparedFormulas.map(formulaKey)).size !== preparedFormulas.length ||
      new Set(preparedMnemonics.map((entry) => entry.code)).size !==
        preparedMnemonics.length ||
      new Set(preparedCards.map((card) => card.id)).size !== preparedCards.length
    ) {
      throw new Error("备份中的 BLD 数据包含重复项");
    }

    const database = await this.openDatabase();
    const transaction = database.transaction(
      [BLD_FORMULA_STORE, BLD_MNEMONIC_STORE, BLD_KNOWLEDGE_CARD_STORE,
        ...(records ? [SOLVE_RECORD_STORE] : [])],
      "readwrite",
    );
    const completion = transactionComplete(transaction);
    const formulaStore = transaction.objectStore(BLD_FORMULA_STORE);
    const mnemonicStore = transaction.objectStore(BLD_MNEMONIC_STORE);
    const cardStore = transaction.objectStore(BLD_KNOWLEDGE_CARD_STORE);
    try {
      formulaStore.clear();
      mnemonicStore.clear();
      cardStore.clear();
      for (const entry of preparedFormulas) {
        formulaStore.put(structuredClone(entry), formulaKey(entry));
      }
      for (const entry of preparedMnemonics) {
        mnemonicStore.put(structuredClone(entry), entry.code);
      }
      for (const card of preparedCards) {
        cardStore.put(structuredClone(card), card.id);
      }
      if (records) {
        const recordStore = transaction.objectStore(SOLVE_RECORD_STORE);
        recordStore.clear();
        for (const record of records) recordStore.put(structuredClone(record));
      }
    } catch (error) {
      transaction.abort();
      await completion.catch(() => undefined);
      throw error;
    }
    await completion;
  }

  async saveFormula(
    entry: FormulaEntryV1,
    previousKey?: string,
  ): Promise<void> {
    const normalized = normalizeFormulaEntry(entry);
    if (!normalized) {
      throw new Error("公式数据无效");
    }
    await this.saveWithKey(
      BLD_FORMULA_STORE,
      formulaKey(normalized),
      normalized,
      previousKey,
      "该编码已有公式",
    );
  }

  async saveMnemonic(
    entry: MnemonicEntryV2,
    previousKey?: string,
  ): Promise<void> {
    const normalized = normalizeMnemonicEntry(entry);
    if (!normalized) {
      throw new Error("联想词数据无效");
    }
    await this.saveWithKey(
      BLD_MNEMONIC_STORE,
      normalized.code,
      normalized,
      previousKey,
      "该 code 已有联想词",
    );
  }

  async replaceMnemonics(
    entries: readonly MnemonicEntryV2[],
  ): Promise<MnemonicEntryV2[]> {
    const normalized = entries.map((entry) => normalizeMnemonicEntry(entry));
    if (normalized.some((entry) => entry === null)) {
      throw new Error("联想词数据无效");
    }
    const prepared = normalized as MnemonicEntryV2[];
    const keys = new Set(prepared.map((entry) => entry.code));
    if (keys.size !== prepared.length) {
      throw new Error("联想词包含重复 code");
    }

    const database = await this.openDatabase();
    const transaction = database.transaction(BLD_MNEMONIC_STORE, "readwrite");
    const completion = transactionComplete(transaction);
    const store = transaction.objectStore(BLD_MNEMONIC_STORE);
    store.clear();
    for (const entry of prepared) {
      store.put(structuredClone(entry), entry.code);
    }
    await completion;
    return prepared.map((entry) => structuredClone(entry));
  }

  async importFormulas(entries: readonly FormulaEntryV1[]): Promise<void> {
    await this.importEntries(
      BLD_FORMULA_STORE,
      entries.map((entry) => [formulaKey(entry), entry] as const),
    );
  }

  async importMnemonics(entries: readonly MnemonicEntryV2[]): Promise<void> {
    await this.importEntries(
      BLD_MNEMONIC_STORE,
      entries.map((entry) => [entry.code, entry] as const),
    );
  }

  private async saveWithKey<T>(
    storeName: string,
    key: string,
    value: T,
    previousKey: string | undefined,
    conflictMessage: string,
  ): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction(storeName, "readwrite");
    const store = transaction.objectStore(storeName);
    const existing = await requestResult(store.get(key));
    if (existing !== undefined && key !== previousKey) {
      transaction.abort();
      await transactionComplete(transaction).catch(() => undefined);
      throw new Error(conflictMessage);
    }
    if (previousKey && previousKey !== key) {
      store.delete(previousKey);
    }
    store.put(structuredClone(value), key);
    await transactionComplete(transaction);
  }

  private async importEntries<T>(
    storeName: string,
    entries: readonly (readonly [string, T])[],
  ): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction(storeName, "readwrite");
    const completion = transactionComplete(transaction);
    const store = transaction.objectStore(storeName);
    for (const [key, entry] of entries) {
      store.put(structuredClone(entry), key);
    }
    await completion;
  }
}
