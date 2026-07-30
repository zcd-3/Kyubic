import type { CfopCrossColor } from "../types/records";

export type AnalysisKind = "cross" | "xcross";
export type AnalysisSlotId =
  | "front-left"
  | "front-right"
  | "back-left"
  | "back-right";

export interface AnalysisCandidate {
  id: string;
  kind: AnalysisKind;
  crossColor: CfopCrossColor;
  slotId?: AnalysisSlotId;
  setupAlg: string;
  solutionAlg: string;
  moveCount: number;
}

export interface SolverRequest {
  jobId: number;
  scramble: string;
  kind: AnalysisKind;
  colors: CfopCrossColor[];
}

export interface SolverSuccess {
  jobId: number;
  ok: true;
  candidates: AnalysisCandidate[];
}

export interface SolverFailure {
  jobId: number;
  ok: false;
  message: string;
}

export type SolverResponse = SolverSuccess | SolverFailure;
