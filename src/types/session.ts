import type { TimedMove } from "./moves";
import type {
  BluetoothConnectionState,
  ConnectedInputDevice,
  InputMode,
} from "./input";
import type { SolveMethod } from "./records";
import type {
  PendingScrambleMove,
  ScrambleToken,
} from "./scramble";
import type {
  BldCodeLengthLimit,
  BldMnemonicPracticeFilter,
  BldRecordScrambleFilter,
  BldScrambleFilter,
  BldSettingsV3,
  BldSolveCode,
} from "../bld/bldTypes";

export type SessionStatus =
  | "ready"
  | "correcting"
  | "inspection"
  | "solving";

export type ScrambleSource = "random" | "manual";

export type ScrambleLoadState =
  | "generating"
  | "ready"
  | "error";

export interface BldSessionState {
  settings: BldSettingsV3;
  solveCode: BldSolveCode | null;
  scrambleFilter: BldRecordScrambleFilter;
  trainingCards: import("../bld/bldTrainingCards").BldTrainingCard[];
  trainingMaterial?: import("../bld/bldRecommendation").BldTrainingMaterialSnapshot;
}

export interface SolveSession {
  status: SessionStatus;
  scrambleSource: ScrambleSource;
  scrambleLoadState: ScrambleLoadState;
  method: SolveMethod;
  bldFilter: BldScrambleFilter;
  bldCodeLengthLimit: BldCodeLengthLimit;
  bldMnemonicPractice?: BldMnemonicPracticeFilter;
  bld: BldSessionState | null;
  inputMode: InputMode;
  bluetoothConnectionState: BluetoothConnectionState;
  connectedDevice: ConnectedInputDevice | null;
  inputStreamValid: boolean;
  inputDiagnostics: string[];
  droppedPacketCount: number;
  scramble: string;
  scrambleTokens: ScrambleToken[];
  scrambleIndex: number;
  pendingScrambleMove: PendingScrambleMove | null;
  deviationMoves: string[];
  correctionMoves: string[];
  inspectionStartedAt: number | null;
  solveStartedAt: number | null;
  inspectionMs: number;
  durationMs: number;
  solveMoves: TimedMove[];
  errorMessage: string | null;
}
