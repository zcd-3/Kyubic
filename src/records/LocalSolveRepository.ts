import type { SolveRecord } from "../types/records";
import type { SolveRepository } from "./SolveRepository";
import {
  LOCAL_DATABASE_NAME,
  openLocalDatabase,
  requestResult,
  SOLVE_RECORD_STORE,
  transactionComplete,
} from "../storage/localDatabase";

type LegacySolveRecord = Omit<SolveRecord, "completedAt"> & {
  completedAt?: string;
  createdAt?: string;
  aiAnalysis?: unknown;
};

function normalizeRecord(value: unknown): SolveRecord | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<LegacySolveRecord>;
  const completedAt = candidate.completedAt ?? candidate.createdAt;
  if (
    typeof candidate.id !== "string" ||
    typeof completedAt !== "string" ||
    Number.isNaN(Date.parse(completedAt))
  ) {
    return null;
  }

  const {
    createdAt: _createdAt,
    aiAnalysis: _aiAnalysis,
    ...record
  } = candidate;
  return normalizeTimingSemantics({
    ...(record as SolveRecord),
    completedAt,
  });
}

function normalizeTimingSemantics(record: SolveRecord): SolveRecord {
  const firstActiveIndex = record.steps.findIndex(
    (step) => !step.skipped,
  );
  const firstActive =
    firstActiveIndex >= 0 ? record.steps[firstActiveIndex] : null;
  const observationWasEmbedded =
    record.inspectionMs > 0 &&
    firstActive !== null &&
    firstActive.inspectMs >= record.inspectionMs &&
    Math.abs(
      record.totalSessionMs -
        (record.durationMs + record.inspectionMs),
    ) <= 1;

  if (!observationWasEmbedded || firstActiveIndex < 0) {
    return record;
  }

  const steps = record.steps.map((step, index) =>
    index === firstActiveIndex
      ? {
          ...step,
          inspectMs: Math.max(
            step.inspectMs - record.inspectionMs,
            0,
          ),
        }
      : step,
  );
  const totalInspectMs = steps.reduce(
    (total, step) => total + step.inspectMs,
    0,
  );
  const totalExecuteMs = steps.reduce(
    (total, step) => total + step.executeMs,
    0,
  );

  return {
    ...record,
    steps,
    totalInspectMs,
    totalExecuteMs,
    totalSessionMs: totalInspectMs + totalExecuteMs,
  };
}

export class LocalSolveRepository implements SolveRepository {
  private databasePromise: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly factory: IDBFactory = globalThis.indexedDB,
    private readonly databaseName = LOCAL_DATABASE_NAME,
  ) {}

  private openDatabase(): Promise<IDBDatabase> {
    if (this.databasePromise) {
      return this.databasePromise;
    }

    this.databasePromise = openLocalDatabase(
      this.factory,
      this.databaseName,
    ).catch((error: unknown) => {
      this.databasePromise = null;
      throw error;
    });

    return this.databasePromise;
  }

  async save(record: SolveRecord): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction(SOLVE_RECORD_STORE, "readwrite");
    const completion = transactionComplete(transaction);
    transaction.objectStore(SOLVE_RECORD_STORE).put(structuredClone(record));
    await completion;
  }

  async getById(id: string): Promise<SolveRecord | null> {
    const database = await this.openDatabase();
    const transaction = database.transaction(SOLVE_RECORD_STORE, "readonly");
    const result = await requestResult(
      transaction.objectStore(SOLVE_RECORD_STORE).get(id),
    );
    return normalizeRecord(result);
  }

  async list(): Promise<SolveRecord[]> {
    const database = await this.openDatabase();
    const transaction = database.transaction(SOLVE_RECORD_STORE, "readonly");
    const values = await requestResult(
      transaction.objectStore(SOLVE_RECORD_STORE).getAll(),
    );
    return values
      .map(normalizeRecord)
      .filter((record): record is SolveRecord => record !== null)
      .sort(
        (left, right) =>
          Date.parse(right.completedAt) -
          Date.parse(left.completedAt),
      )
      .map((record) => structuredClone(record));
  }

  async delete(id: string): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction(SOLVE_RECORD_STORE, "readwrite");
    const completion = transactionComplete(transaction);
    transaction.objectStore(SOLVE_RECORD_STORE).delete(id);
    await completion;
  }

  async clear(): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction(SOLVE_RECORD_STORE, "readwrite");
    const completion = transactionComplete(transaction);
    transaction.objectStore(SOLVE_RECORD_STORE).clear();
    await completion;
  }
}
