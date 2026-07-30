import type {
  AnalysisKind,
  AnalysisSlotId,
} from "../analysis/analysisTypes";
import type { CfopCrossColor } from "../types/records";

export interface OtherColorMinimum {
  color: CfopCrossColor;
  moveCount: number;
  sequence: string;
}

export interface DeepSeekComparisonInput {
  kind: AnalysisKind;
  crossColor: CfopCrossColor;
  slotId?: AnalysisSlotId;
  playerSequence: string;
  playerMoveCount: number;
  recommendedSequence: string;
  recommendedMoveCount: number;
  otherColorMinimums: OtherColorMinimum[];
}

export interface DeepSeekComparisonResponse {
  summary: string;
  model: string;
}
