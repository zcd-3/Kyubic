import type {
  BldCodeLengthLimit,
  BldMnemonicPracticeFilter,
  BldScrambleFilter,
  BldScrambleGenerator,
  BldSettingsV3,
  GeneratedBldScramble,
} from "./bldTypes";
import type {
  BldGeneratorRequest,
  BldGeneratorResponse,
} from "./bldGeneratorMessages";
import type { BldRecommendationSnapshot } from "./bldRecommendation";

interface PendingRequest {
  resolve(value: GeneratedBldScramble): void;
  reject(error: Error): void;
}

export class BldScrambleClient implements BldScrambleGenerator {
  private worker: Worker | null = null;
  private nextJobId = 1;
  private readonly pending = new Map<number, PendingRequest>();

  private ensureWorker(): Worker {
    if (this.worker) {
      return this.worker;
    }
    const worker = this.worker = new Worker(
      new URL("./bldScrambleWorker.ts", import.meta.url),
      { type: "module" },
    );
    this.worker.addEventListener(
      "message",
      (event: MessageEvent<BldGeneratorResponse>) => {
        const response = event.data;
        const pending = this.pending.get(response.jobId);
        if (!pending) {
          return;
        }
        this.pending.delete(response.jobId);
        if (response.ok) {
          pending.resolve(response.result);
        } else {
          pending.reject(new Error(response.message));
        }
      },
    );
    this.worker.addEventListener("error", (event) => {
      if (this.worker !== worker) return;
      const error = new Error(event.message || "盲拧打乱 Worker 失败");
      this.failWorker(error);
    });
    worker.addEventListener("messageerror", () => {
      if (this.worker === worker) this.failWorker(new Error("盲拧打乱 Worker 消息无效"));
    });
    return this.worker;
  }

  generate(
    filter: BldScrambleFilter,
    settings: BldSettingsV3,
    options: {
      codeLengthLimit: BldCodeLengthLimit;
      mnemonicPractice?: BldMnemonicPracticeFilter;
      recommendation: BldRecommendationSnapshot | null;
    } = { codeLengthLimit: 13, recommendation: null },
  ): Promise<GeneratedBldScramble> {
    const jobId = this.nextJobId++;
    const request: BldGeneratorRequest = {
      jobId,
      filter,
      codeLengthLimit: options.codeLengthLimit,
      mnemonicPractice: options.mnemonicPractice && structuredClone(options.mnemonicPractice),
      settings: structuredClone(settings),
      recommendation: options.recommendation && (
          options.recommendation.formulaEnabled ||
          options.recommendation.mnemonicEnabled
        )
        ? structuredClone(options.recommendation)
        : null,
      training: options.recommendation
        ? {
            filledFormulaKeys: [...options.recommendation.filledFormulaKeys],
            filledMnemonicCodes: [...options.recommendation.filledMnemonicCodes],
          }
        : null,
    };
    return new Promise((resolve, reject) => {
      this.pending.set(jobId, { resolve, reject });
      try {
        this.ensureWorker().postMessage(request);
      } catch (error) {
        this.failWorker(error instanceof Error ? error : new Error("盲拧打乱 Worker 失败"));
      }
    });
  }

  destroy(): void {
    this.failWorker(new Error("盲拧打乱生成已取消"));
  }

  private failWorker(error: Error): void {
    this.worker?.terminate();
    this.worker = null;
    for (const pending of this.pending.values()) {
      pending.reject(error);
    }
    this.pending.clear();
  }
}
