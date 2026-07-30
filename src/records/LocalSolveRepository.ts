import type {
  AiReplayAnalysis,
  SolveRecord,
} from "../types/records";
import type { SolveRepository } from "./SolveRepository";

const DATABASE_NAME = "cube-pulse";
const DATABASE_VERSION = 1;
const STORE_NAME = "solve-records";
const COMPLETED_AT_INDEX = "completedAt";

type LegacySolveRecord = Omit<SolveRecord, "completedAt"> & {
  completedAt?: string;
  createdAt?: string;
};

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result), {
      once: true,
    });
    request.addEventListener(
      "error",
      () => reject(request.error ?? new Error("本地记录操作失败")),
      { once: true },
    );
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.addEventListener("complete", () => resolve(), {
      once: true,
    });
    transaction.addEventListener(
      "abort",
      () =>
        reject(
          transaction.error ?? new Error("本地记录事务已中止"),
        ),
      { once: true },
    );
    transaction.addEventListener(
      "error",
      () =>
        reject(
          transaction.error ?? new Error("本地记录事务失败"),
        ),
      { once: true },
    );
  });
}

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

  const { createdAt: _createdAt, ...record } = candidate;
  return normalizeTimingSemantics({
    ...(record as SolveRecord),
    completedAt,
  });
}

function normalizeTimingSemantics(record: SolveRecord): SolveRecord {
  if (record.method === "bld" && record.resultTimeMs === undefined) {
    record = {
      ...record,
      resultTimeMs: record.inspectionMs + record.durationMs,
    };
  }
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
    private readonly databaseName = DATABASE_NAME,
  ) {}

  private openDatabase(): Promise<IDBDatabase> {
    if (this.databasePromise) {
      return this.databasePromise;
    }

    this.databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
      if (!this.factory) {
        reject(new Error("当前浏览器不支持本地记录"));
        return;
      }

      const request = this.factory.open(
        this.databaseName,
        DATABASE_VERSION,
      );
      request.addEventListener("upgradeneeded", () => {
        const database = request.result;
        const store = database.objectStoreNames.contains(STORE_NAME)
          ? request.transaction?.objectStore(STORE_NAME)
          : database.createObjectStore(STORE_NAME, { keyPath: "id" });
        if (
          store &&
          !store.indexNames.contains(COMPLETED_AT_INDEX)
        ) {
          store.createIndex(COMPLETED_AT_INDEX, "completedAt");
        }
      });
      request.addEventListener("success", () => resolve(request.result), {
        once: true,
      });
      request.addEventListener(
        "error",
        () =>
          reject(
            request.error ?? new Error("无法打开本地记录数据库"),
          ),
        { once: true },
      );
      request.addEventListener(
        "blocked",
        () => reject(new Error("本地记录数据库正在被其他页面占用")),
        { once: true },
      );
    }).catch((error: unknown) => {
      this.databasePromise = null;
      throw error;
    });

    return this.databasePromise;
  }

  async save(record: SolveRecord): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const completion = transactionComplete(transaction);
    transaction.objectStore(STORE_NAME).put(structuredClone(record));
    await completion;
  }

  async saveAiAnalysis(
    id: string,
    analysis: AiReplayAnalysis,
  ): Promise<SolveRecord> {
    const database = await this.openDatabase();
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const completion = transactionComplete(transaction);
    const store = transaction.objectStore(STORE_NAME);
    const existing = normalizeRecord(await requestResult(store.get(id)));
    if (!existing) {
      transaction.abort();
      try {
        await completion;
      } catch {
        // The stable not-found error below is more useful to callers.
      }
      throw new Error("找不到需要更新的历史记录");
    }
    const updated: SolveRecord = {
      ...existing,
      aiAnalysis: structuredClone(analysis),
    };
    store.put(structuredClone(updated));
    await completion;
    return structuredClone(updated);
  }

  async getById(id: string): Promise<SolveRecord | null> {
    const database = await this.openDatabase();
    const transaction = database.transaction(STORE_NAME, "readonly");
    const result = await requestResult(
      transaction.objectStore(STORE_NAME).get(id),
    );
    return normalizeRecord(result);
  }

  async list(): Promise<SolveRecord[]> {
    const database = await this.openDatabase();
    const transaction = database.transaction(STORE_NAME, "readonly");
    const values = await requestResult(
      transaction.objectStore(STORE_NAME).getAll(),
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
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const completion = transactionComplete(transaction);
    transaction.objectStore(STORE_NAME).delete(id);
    await completion;
  }

  async clear(): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const completion = transactionComplete(transaction);
    transaction.objectStore(STORE_NAME).clear();
    await completion;
  }
}
