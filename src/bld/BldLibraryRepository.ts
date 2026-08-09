import {
  BLD_FORMULA_STORE,
  BLD_MNEMONIC_STORE,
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
  type MnemonicEntryV1,
} from "./bldLibraryTypes";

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
      .map((entry) => structuredClone(entry));
  }

  async listMnemonics(): Promise<MnemonicEntryV1[]> {
    const database = await this.openDatabase();
    const values = await requestResult(
      database
        .transaction(BLD_MNEMONIC_STORE, "readonly")
        .objectStore(BLD_MNEMONIC_STORE)
        .getAll(),
    );
    return values
      .map(normalizeMnemonicEntry)
      .filter((entry): entry is MnemonicEntryV1 => entry !== null)
      .map((entry) => structuredClone(entry));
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
    entry: MnemonicEntryV1,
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

  async importFormulas(entries: readonly FormulaEntryV1[]): Promise<void> {
    await this.importEntries(
      BLD_FORMULA_STORE,
      entries.map((entry) => [formulaKey(entry), entry] as const),
    );
  }

  async importMnemonics(entries: readonly MnemonicEntryV1[]): Promise<void> {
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
