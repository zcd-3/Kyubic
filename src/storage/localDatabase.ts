export const LOCAL_DATABASE_NAME = "cube-pulse";
export const LOCAL_DATABASE_VERSION = 4;
export const SOLVE_RECORD_STORE = "solve-records";
export const BLD_FORMULA_STORE = "bld-formulas";
export const BLD_MNEMONIC_STORE = "bld-mnemonics";
export const BLD_KNOWLEDGE_CARD_STORE = "bld-knowledge-cards";
export const COMPLETED_AT_INDEX = "completedAt";
const LEGACY_BLD_REVIEW_CARD_STORE = "bld-review-cards";

export function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result), {
      once: true,
    });
    request.addEventListener(
      "error",
      () => reject(request.error ?? new Error("本地数据操作失败")),
      { once: true },
    );
  });
}

export function transactionComplete(
  transaction: IDBTransaction,
): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.addEventListener("complete", () => resolve(), {
      once: true,
    });
    transaction.addEventListener(
      "abort",
      () =>
        reject(
          transaction.error ?? new Error("本地数据事务已中止"),
        ),
      { once: true },
    );
    transaction.addEventListener(
      "error",
      () =>
        reject(
          transaction.error ?? new Error("本地数据事务失败"),
        ),
      { once: true },
    );
  });
}

export function openLocalDatabase(
  factory: IDBFactory = globalThis.indexedDB,
  databaseName = LOCAL_DATABASE_NAME,
): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (!factory) {
      reject(new Error("当前浏览器不支持本地数据存储"));
      return;
    }

    const request = factory.open(databaseName, LOCAL_DATABASE_VERSION);
    request.addEventListener("upgradeneeded", () => {
      const database = request.result;
      const solveStore = database.objectStoreNames.contains(
        SOLVE_RECORD_STORE,
      )
        ? request.transaction?.objectStore(SOLVE_RECORD_STORE)
        : database.createObjectStore(SOLVE_RECORD_STORE, {
            keyPath: "id",
          });
      if (
        solveStore &&
        !solveStore.indexNames.contains(COMPLETED_AT_INDEX)
      ) {
        solveStore.createIndex(COMPLETED_AT_INDEX, "completedAt");
      }
      if (!database.objectStoreNames.contains(BLD_FORMULA_STORE)) {
        database.createObjectStore(BLD_FORMULA_STORE);
      }
      if (!database.objectStoreNames.contains(BLD_MNEMONIC_STORE)) {
        database.createObjectStore(BLD_MNEMONIC_STORE);
      }
      if (database.objectStoreNames.contains(LEGACY_BLD_REVIEW_CARD_STORE)) {
        database.deleteObjectStore(LEGACY_BLD_REVIEW_CARD_STORE);
      }
      if (!database.objectStoreNames.contains(BLD_KNOWLEDGE_CARD_STORE)) {
        database.createObjectStore(BLD_KNOWLEDGE_CARD_STORE);
      }
    });
    request.addEventListener(
      "success",
      () => {
        const database = request.result;
        database.addEventListener("versionchange", () => database.close());
        resolve(database);
      },
      { once: true },
    );
    request.addEventListener(
      "error",
      () =>
        reject(
          request.error ?? new Error("无法打开本地数据库"),
        ),
      { once: true },
    );
    request.addEventListener(
      "blocked",
      () => reject(new Error("本地数据库正在被其他页面占用")),
      { once: true },
    );
  });
}
