export type BldStepId = `bld-${number}` | "bld-error";

export type BldCodeUnitKind =
  | "edge-cycle"
  | "corner-cycle"
  | "parity";

export type BldCodeUnitSource = "player" | "inferred";

export interface BldCodeUnit {
  id: string;
  kind: BldCodeUnitKind;
  label: string;
  edgeTargets: string[];
  cornerTargets: string[];
  source: BldCodeUnitSource;
  stepId?: BldStepId;
}
export interface BldProgressAnalysisV1 {
  version: 1;
  units: BldCodeUnit[];
  /** Actual-player code boundaries used only for mnemonic review. */
  mnemonicUnits?: BldCodeUnit[];
  trustedThroughMoveIndex: number;
  errorStepId?: "bld-error";
}

export type BldDetectedStepKind =
  | "bld-edge-cycle"
  | "bld-corner-cycle"
  | "bld-parity"
  | "bld-error";

export interface BldDetectedStep {
  id: BldStepId;
  kind: BldDetectedStepKind;
  label: string;
  edgeTargets: string[];
  cornerTargets: string[];
  startMoveIndex: number;
  endMoveIndex: number;
  startMs: number;
  endMs: number;
}

export interface BldProgressAnalysisResult {
  detectedSteps: BldDetectedStep[];
  progress: BldProgressAnalysisV1;
  diagnostics: string[];
}
