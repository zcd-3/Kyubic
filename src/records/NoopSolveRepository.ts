import type { SolveRecord } from "../types/records";
import type { SolveRepository } from "./SolveRepository";

export class NoopSolveRepository implements SolveRepository {
  async save(_record: SolveRecord): Promise<void> {
    return;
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
