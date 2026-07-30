import type { CfopCrossColor } from "../types/records";
import type {
  AnalysisCandidate,
  AnalysisKind,
  SolverRequest,
  SolverResponse,
} from "./analysisTypes";

interface PendingRequest {
  resolve(candidates: AnalysisCandidate[]): void;
  reject(error: Error): void;
}

export class CubeSolverClient {
  private worker: Worker | null = null;
  private nextJobId = 1;
  private readonly pending = new Map<number, PendingRequest>();
  private readonly cache = new Map<string, AnalysisCandidate[]>();

  private ensureWorker(): Worker {
    if (this.worker) {
      return this.worker;
    }
    this.worker = new Worker(
      new URL("./cubeSolverWorker.ts", import.meta.url),
      { type: "module" },
    );
    this.worker.addEventListener(
      "message",
      (event: MessageEvent<SolverResponse>) => {
        const response = event.data;
        const pending = this.pending.get(response.jobId);
        if (!pending) {
          return;
        }
        this.pending.delete(response.jobId);
        if (response.ok) {
          pending.resolve(response.candidates);
        } else {
          pending.reject(new Error(response.message));
        }
      },
    );
    this.worker.addEventListener("error", (event) => {
      const error = new Error(event.message || "最佳解分析 Worker 失败");
      for (const pending of this.pending.values()) {
        pending.reject(error);
      }
      this.pending.clear();
    });
    return this.worker;
  }

  analyze(
    scramble: string,
    kind: AnalysisKind,
    colors: readonly CfopCrossColor[],
  ): Promise<AnalysisCandidate[]> {
    const normalizedColors = [...new Set(colors)];
    const cacheKey = [
      "cube-solver@2.4.1",
      scramble.trim().replace(/\s+/g, " "),
      kind,
      normalizedColors.join(","),
    ].join("|");
    const cached = this.cache.get(cacheKey);
    if (cached) {
      return Promise.resolve(structuredClone(cached));
    }

    const jobId = this.nextJobId++;
    const request: SolverRequest = {
      jobId,
      scramble,
      kind,
      colors: normalizedColors,
    };
    return new Promise<AnalysisCandidate[]>((resolve, reject) => {
      this.pending.set(jobId, {
        resolve: (candidates) => {
          this.cache.set(cacheKey, structuredClone(candidates));
          resolve(structuredClone(candidates));
        },
        reject,
      });
      this.ensureWorker().postMessage(request);
    });
  }

  destroy(): void {
    this.worker?.terminate();
    this.worker = null;
    const error = new Error("最佳解分析已取消");
    for (const pending of this.pending.values()) {
      pending.reject(error);
    }
    this.pending.clear();
  }
}
