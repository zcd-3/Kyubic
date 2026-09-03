import {
  BLD_FORMULA_STORE,
  BLD_MNEMONIC_STORE,
  BLD_REVIEW_CARD_STORE,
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
import {
  bldReviewCardId,
  normalizeBldReviewCard,
  reviewBldCard,
  type BldFsrsParameters,
  type BldReviewCardV1,
  type BldReviewItemType,
  type BldReviewRating,
  type BldReviewResult,
} from "./bldMemory";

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

  async listReviewCards(): Promise<BldReviewCardV1[]> {
    const database = await this.openDatabase();
    const values = await requestResult(
      database
        .transaction(BLD_REVIEW_CARD_STORE, "readonly")
        .objectStore(BLD_REVIEW_CARD_STORE)
        .getAll(),
    );
    return values
      .map(normalizeBldReviewCard)
      .filter((card): card is BldReviewCardV1 => card !== null)
      .map((card) => structuredClone(card));
  }

  async review(
    itemType: BldReviewItemType,
    itemKey: string,
    rating: BldReviewRating,
    parameters: BldFsrsParameters,
    now = new Date(),
    baseCard?: BldReviewCardV1 | null,
  ): Promise<BldReviewResult> {
    const database = await this.openDatabase();
    const transaction = database.transaction(
      BLD_REVIEW_CARD_STORE,
      "readwrite",
    );
    const completion = transactionComplete(transaction);
    const store = transaction.objectStore(BLD_REVIEW_CARD_STORE);
    const id = bldReviewCardId(itemType, itemKey);
    const persisted = normalizeBldReviewCard(
      await requestResult(store.get(id)),
    );
    const current = baseCard === undefined
      ? persisted
      : normalizeBldReviewCard(baseCard);
    const next = reviewBldCard(
      current,
      itemType,
      itemKey,
      rating,
      parameters,
      now,
    );
    store.put(structuredClone(next), next.id);
    await completion;
    return {
      card: structuredClone(next),
      baseCard: current ? structuredClone(current) : null,
    };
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

  async replaceMnemonics(
    entries: readonly MnemonicEntryV1[],
  ): Promise<MnemonicEntryV1[]> {
    const normalized = entries.map((entry) => normalizeMnemonicEntry(entry));
    if (normalized.some((entry) => entry === null)) {
      throw new Error("联想词数据无效");
    }
    const prepared = normalized as MnemonicEntryV1[];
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
