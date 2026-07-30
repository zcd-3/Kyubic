import type {
  AiReplayAnalysis,
  SolveRecord,
} from "../types/records";
import type { SolveRepository } from "./SolveRepository";

export class NoopSolveRepository implements SolveRepository {
  async save(_record: SolveRecord): Promise<void> {
    return;
  }

  async saveAiAnalysis(
    _id: string,
    _analysis: AiReplayAnalysis,
  ): Promise<SolveRecord> {
    throw new Error("当前记录仓库不支持 AI 分析持久化");
  }

  async getById(_id: string): Promise<SolveRecord | null> {
    return null;
  }

  async list(): Promise<SolveRecord[]> {
    return [];
  }

  async delete(_id: string): Promise<void> {
    return;
  }

  async clear(): Promise<void> {
    return;
  }
}
