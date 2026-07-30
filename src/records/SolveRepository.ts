import type {
  AiReplayAnalysis,
  SolveRecord,
} from "../types/records";

export interface SolveRepository {
  save(record: SolveRecord): Promise<void>;
  saveAiAnalysis?(
    id: string,
    analysis: AiReplayAnalysis,
  ): Promise<SolveRecord>;
  getById(id: string): Promise<SolveRecord | null>;
  list(): Promise<SolveRecord[]>;
  delete(id: string): Promise<void>;
  clear(): Promise<void>;
}
