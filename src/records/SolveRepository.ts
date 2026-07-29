import type { SolveRecord } from "../types/records";

export interface SolveRepository {
  save(record: SolveRecord): Promise<void>;
  getById(id: string): Promise<SolveRecord | null>;
  list(): Promise<SolveRecord[]>;
  delete(id: string): Promise<void>;
  clear(): Promise<void>;
}
