import type { CfopCrossColor, CfopStepId } from "../types/records";

export type F2LSlotId =
  | "front-right"
  | "front-left"
  | "back-left"
  | "back-right";

export interface PieceTarget {
  orbit: "EDGES" | "CORNERS";
  position: number;
  piece: number;
  orientation: number;
}

export interface F2LSlotDefinition {
  id: F2LSlotId;
  corner: PieceTarget;
  edge: PieceTarget;
}

export interface CfopFrame {
  id: string;
  crossColor: CfopCrossColor;
  crossEdges: readonly PieceTarget[];
  f2lSlots: readonly F2LSlotDefinition[];
  lastLayerEdges: readonly PieceTarget[];
  lastLayerCorners: readonly PieceTarget[];
}

export interface CfopStateSnapshot {
  crossComplete: boolean;
  solvedF2LSlots: readonly F2LSlotId[];
  ollComplete: boolean;
  solved: boolean;
}

export interface CfopMilestone {
  stepId: CfopStepId;
  completedAtMoveIndex: number;
  completedAtMs: number;
  solvedSlotIds: readonly F2LSlotId[];
  completionSource: "initial-state" | "move";
  newSlotId?: F2LSlotId;
}

export interface CfopCandidateAnalysis {
  color: CfopCrossColor;
  frame: CfopFrame;
  milestones: readonly CfopMilestone[];
}

export interface CfopAnalysisResult extends CfopCandidateAnalysis {
  diagnostics: string[];
}

