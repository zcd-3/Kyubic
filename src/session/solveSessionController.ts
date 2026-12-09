import type { CubeStateTracker } from "../cube/cubeStateTracker";
import type { CubeState } from "../cube/cubeTypes";
import type { CubingPlayerAdapter } from "../cube/cubingPlayerAdapter";
import {
  createCfopAnalyzer,
  type CfopAnalyzer,
} from "../cfop/cfopAnalyzer";
import { normalizeMove } from "../cube/moveNormalizer";
import {
  combineDoubleTurn,
  combineSimultaneousSliceMoves,
  DOUBLE_TURN_COMBINE_WINDOW_MS,
  SLICE_MOVE_COMBINE_WINDOW_MS,
} from "../input/moveInputCombiner";
import { BluetoothFaceMapper } from "../input/bluetoothFaceMapper";
import {
  createRouxSolveRecord,
  createSolveRecord,
} from "../records/createSolveRecord";
import { createBldSolveRecord } from "../records/createBldSolveRecord";
import type { SolveRepository } from "../records/SolveRepository";
import { analyzeRouxProgress } from "../roux/analyzeRouxProgress";
import { encodeBldScramble } from "../bld/bldEncoder";
import { analyzeBldProgress } from "../bld/bldProgressAnalyzer";
import type {
  BldCodeLengthLimit,
  BldMnemonicPracticeFilter,
  BldScrambleFilter,
  BldScrambleGenerator,
  BldSettingsV3,
  BldSolveCode,
} from "../bld/bldTypes";
import type {
  BldRecommendationSnapshot,
  BldTrainingMaterialSnapshot,
} from "../bld/bldRecommendation";
import { getBldRecommendationTrainingCards } from "../bld/bldRecommendation";
import type { BldTrainingCard } from "../bld/bldTrainingCards";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import { normalizeBldMnemonicPractice } from "../bld/bldMnemonicPractice";
import { resolveFixedOrientation } from "../orientation/fixedOrientation";
import {
  calculateCorrection,
  simplifyMoves,
} from "../scramble/correctionCalculator";
import {
  matchScrambleInput,
} from "../scramble/scrambleMatcher";
import { parseScramble } from "../scramble/scrambleParser";
import type { ScrambleGenerator } from "../scramble/ScrambleGenerator";
import type { MoveInputEvent } from "../types/moves";
import {
  FINISH_ANIMATION_BUFFER_MS,
  SCRAMBLE_TURN_ANIMATION_DURATION_MS,
} from "../timing/animationTiming";
import type {
  BluetoothConnectionState,
  ConnectedInputDevice,
  InputMode,
} from "../types/input";
import type {
  CfopCrossColor,
  SolveGroup,
  SolveMethod,
  SolveOutcome,
  SolveRecord,
} from "../types/records";
import type {
  ScrambleLoadState,
  ScrambleSource,
  SolveSession,
} from "../types/session";
import {
  canConfigureSession,
  canReplaceScramble,
  cloneSession,
  createInitialSession,
} from "./SolveSession";

export interface SolveSessionController {
  getState(): SolveSession;
  subscribe(listener: (state: SolveSession) => void): () => void;
  setPlayerAdapter(adapter: CubingPlayerAdapter | null): void;
  setMethod(method: SolveMethod): void;
  setCfopCrossColors(colors: readonly CfopCrossColor[]): void;
  setBldSettings(settings: BldSettingsV3): void;
  setBldRecommendation(recommendation: BldRecommendationSnapshot | null): void;
  setBldFilter(filter: BldScrambleFilter): void;
  setBldCodeLengthLimit(limit: BldCodeLengthLimit): void;
  setBldMnemonicPractice(filter: BldMnemonicPracticeFilter | undefined): void;
  setRecordGroup(group: SolveGroup): void;
  setInputSuspended(suspended: boolean): void;
  setManualTimerEnabled(enabled: boolean): void;
  setInputMode(mode: InputMode): void;
  setBluetoothConnection(
    connectionState: BluetoothConnectionState,
    device?: ConnectedInputDevice | null,
  ): void;
  invalidateInputStream(reason: string, droppedPacketCount?: number): void;
  beginScramble(
    scramble: string,
    source?: ScrambleSource,
  ): void;
  generateRandomScramble(): void;
  handleInput(event: MoveInputEvent): void;
  startManualTimer(at?: number): void;
  stopManualTimer(at?: number): void;
  markDnf(): void;
  reset(): void;
  destroy(): void;
}

export const SCRAMBLE_SETTLE_DELAY_MS =
  SCRAMBLE_TURN_ANIMATION_DURATION_MS +
  FINISH_ANIMATION_BUFFER_MS;

export interface SolveSessionEvents {
  onRecordCreated?(record: SolveRecord): void;
  onRecordSaved(record: SolveRecord): void;
  onRecordSaveFailed?(record: SolveRecord, error: Error): void;
  onBldCodeLengthLimitReset?(): void;
}

export interface SolveSessionControllerOptions {
  cfopCrossColors?: readonly CfopCrossColor[];
  bldSettings?: BldSettingsV3;
  bldScrambleGenerator?: BldScrambleGenerator;
  recordGroup?: SolveGroup;
  manualTimerEnabled?: boolean;
  initialMethod?: SolveMethod;
  initialInputMode?: InputMode;
  initialBldFilter?: BldScrambleFilter;
  initialBldCodeLengthLimit?: BldCodeLengthLimit;
  initialBldMnemonicPractice?: BldMnemonicPracticeFilter;
  initialBldRecommendation?: BldRecommendationSnapshot | null;
}

export function createSolveSessionController(
  tracker: CubeStateTracker,
  repository: SolveRepository,
  events: SolveSessionEvents | ((record: SolveRecord) => void),
  randomScrambleGenerator?: ScrambleGenerator,
  options: SolveSessionControllerOptions = {},
): SolveSessionController {
  let state = createInitialSession(
    randomScrambleGenerator ? "generating" : "ready",
  );
  state = {
    ...state,
    method: options.initialMethod ?? state.method,
    inputMode: options.initialInputMode ?? state.inputMode,
    bldFilter: options.initialBldFilter ?? state.bldFilter,
    bldMnemonicPractice: normalizeBldMnemonicPractice(options.initialBldMnemonicPractice),
    bldCodeLengthLimit:
      options.initialBldCodeLengthLimit ?? state.bldCodeLengthLimit,
  };
  let playerAdapter: CubingPlayerAdapter | null = null;
  let transitionTimer: number | null = null;
  let pendingSolvedTimer: number | null = null;
  let pendingSliceTimer: number | null = null;
  let pendingSliceEvent: {
    mapped: MoveInputEvent;
  } | null = null;
  let destroyed = false;
  let scrambleRequestId = 0;
  let cfopAnalyzer: CfopAnalyzer | null = null;
  let solveInitialState: CubeState | null = null;
  let pendingCfopCrossColors: CfopCrossColor[] = [
    ...(options.cfopCrossColors ?? ["white", "yellow"]),
  ];
  let activeCfopCrossColors: CfopCrossColor[] | null = null;
  let pendingBldSettings = structuredClone(
    options.bldSettings ?? DEFAULT_BLD_SETTINGS,
  );
  let pendingBldRecommendation = structuredClone(
    options.initialBldRecommendation ?? null,
  );
  let recordGroup: SolveGroup = options.recordGroup ?? 1;
  let manualTimerEnabled = options.manualTimerEnabled ?? false;
  let inputSuspended = false;
  let finishOutcome: SolveOutcome | null = null;
  const bluetoothFaceMapper = new BluetoothFaceMapper();
  const listeners = new Set<(next: SolveSession) => void>();

  function emit(): void {
    const snapshot = cloneSession(state);
    listeners.forEach((listener) => listener(snapshot));
  }

  function clearTimers(): void {
    if (transitionTimer !== null) {
      globalThis.clearTimeout(transitionTimer);
      transitionTimer = null;
    }
    if (pendingSolvedTimer !== null) {
      globalThis.clearTimeout(pendingSolvedTimer);
      pendingSolvedTimer = null;
    }
    if (pendingSliceTimer !== null) {
      globalThis.clearTimeout(pendingSliceTimer);
      pendingSliceTimer = null;
    }
    pendingSliceEvent = null;
  }

  function notifyRecordSaved(record: SolveRecord): void {
    if (typeof events === "function") {
      events(record);
      return;
    }
    events.onRecordSaved(record);
  }

  function notifyRecordCreated(record: SolveRecord): void {
    if (typeof events !== "function") {
      events.onRecordCreated?.(record);
    }
  }

  function notifyBldCodeLengthLimitReset(): void {
    if (typeof events !== "function") {
      events.onBldCodeLengthLimitReset?.();
    }
  }

  function notifyRecordSaveFailed(
    record: SolveRecord,
    error: Error,
  ): void {
    if (typeof events !== "function" && events.onRecordSaveFailed) {
      events.onRecordSaveFailed(record, error);
      return;
    }
    state = {
      ...state,
      errorMessage: "记录保存失败，请重试",
    };
    emit();
  }

  function resetCoordinateSystem(): void {
    const bldOrientation =
      state.method === "bld"
        ? resolveFixedOrientation(pendingBldSettings.orientation)
        : null;
    bluetoothFaceMapper.setInitialMapping(
      bldOrientation?.deviceFaceToLogicalFace ?? {
        U: "U",
        D: "D",
        L: "L",
        R: "R",
        F: "F",
        B: "B",
      },
    );
    playerAdapter?.setPuzzleOrientation?.(
      bldOrientation?.rotationAlg ?? "",
    );
    if (state.method !== "bld") {
      playerAdapter?.resetView?.();
    }
  }

  function resetRuntime(
    scrambleLoadState: ScrambleLoadState,
  ): void {
    clearTimers();
    tracker.reset();
    resetCoordinateSystem();
    const initial = createInitialSession(scrambleLoadState);
    state = {
      ...initial,
      method: state.method,
      bldFilter: state.bldFilter,
      bldCodeLengthLimit: state.bldCodeLengthLimit,
      bldMnemonicPractice: state.bldMnemonicPractice,
      inputMode: state.inputMode,
      bluetoothConnectionState: state.bluetoothConnectionState,
      connectedDevice: state.connectedDevice,
    };
    cfopAnalyzer = null;
    solveInitialState = null;
    activeCfopCrossColors = null;
    finishOutcome = null;
  }

  function reset(): void {
    if (
      randomScrambleGenerator ||
      (state.method === "bld" && options.bldScrambleGenerator)
    ) {
      generateRandomScramble(true);
      return;
    }
    scrambleRequestId += 1;
    resetRuntime("ready");
    emit();
  }

  function setMethod(method: SolveMethod): void {
    if (destroyed || state.method === method) {
      return;
    }
    state = { ...state, method };
    reset();
  }

  function setCfopCrossColors(
    colors: readonly CfopCrossColor[],
  ): void {
    const normalized = [...new Set(colors)].filter(
      (color): color is CfopCrossColor =>
        color === "white" || color === "yellow",
    );
    if (normalized.length === 0) {
      throw new Error("CFOP 至少需要一种底色");
    }
    pendingCfopCrossColors = normalized;
  }

  function setBldSettings(settings: BldSettingsV3): void {
    pendingBldSettings = structuredClone(settings);
  }

  function setBldRecommendation(
    recommendation: BldRecommendationSnapshot | null,
  ): void {
    pendingBldRecommendation = structuredClone(recommendation);
  }

  function setBldFilter(filter: BldScrambleFilter): void {
    if (state.method !== "bld" || state.bldFilter === filter) {
      return;
    }
    state = { ...state, bldFilter: filter };
    emit();
  }

  function setBldCodeLengthLimit(limit: BldCodeLengthLimit): void {
    if (state.method !== "bld" || state.bldCodeLengthLimit === limit) {
      return;
    }
    state = { ...state, bldCodeLengthLimit: limit };
    emit();
  }

  function setBldMnemonicPractice(filter: BldMnemonicPracticeFilter | undefined): void {
    const normalized = normalizeBldMnemonicPractice(filter);
    if (filter && !normalized) {
      throw new Error("棱、角至少各选择一个首字母");
    }
    state = { ...state, bldMnemonicPractice: normalized };
    emit();
  }

  function setRecordGroup(group: SolveGroup): void {
    recordGroup = group;
  }

  function setInputSuspended(suspended: boolean): void {
    inputSuspended = suspended;
  }

  function setManualTimerEnabled(enabled: boolean): void {
    if (!destroyed && canReplaceScramble(state)) {
      manualTimerEnabled = enabled;
    }
  }

  function setInputMode(mode: InputMode): void {
    if (!canConfigureSession(state) || state.inputMode === mode) {
      return;
    }
    state = {
      ...state,
      inputMode: mode,
      inputStreamValid: true,
      inputDiagnostics: [],
    };
    emit();
  }

  function setBluetoothConnection(
    connectionState: BluetoothConnectionState,
    device: ConnectedInputDevice | null = state.connectedDevice,
  ): void {
    state = {
      ...state,
      bluetoothConnectionState: connectionState,
      connectedDevice:
        connectionState === "connected" ? device : null,
    };
    emit();
  }

  function invalidateInputStream(
    reason: string,
    droppedPacketCount = 0,
  ): void {
    state = {
      ...state,
      inputStreamValid: false,
      inputDiagnostics: [...state.inputDiagnostics, reason],
      droppedPacketCount:
        state.droppedPacketCount + droppedPacketCount,
      errorMessage: "输入流已中断，请 Reset 后重新开始",
    };
    emit();
  }

  function applyScramble(
    scramble: string,
    source: ScrambleSource,
    bldCode: BldSolveCode | null = null,
    trainingCards: readonly BldTrainingCard[] | null = null,
    trainingMaterial: BldTrainingMaterialSnapshot | null =
      pendingBldRecommendation,
  ): void {
    if (source === "manual" && !canReplaceScramble(state)) {
      return;
    }

    const tokens = parseScramble(scramble);
    const generatedScramble = state.scrambleLoadState === "generating";
    if (!generatedScramble) {
      resetRuntime("ready");
    }
    state = {
      ...state,
      status: "ready",
      scrambleLoadState: "ready",
      scrambleSource: source,
      scramble: tokens.map((token) => token.notation).join(" "),
      scrambleTokens: tokens,
      bld:
        state.method === "bld"
          ? {
              settings: structuredClone(pendingBldSettings),
              solveCode: bldCode,
              scrambleFilter:
                source === "manual" ? "manual" : state.bldFilter,
              trainingCards: (
                trainingCards ?? (bldCode
                  ? getBldRecommendationTrainingCards(
                      bldCode,
                      pendingBldSettings,
                      pendingBldRecommendation,
                    )
                  : [])
              ).map((card) => ({ ...card })),
              trainingMaterial: trainingMaterial
                ? {
                    filledFormulaKeys: [
                      ...trainingMaterial.filledFormulaKeys,
                    ],
                    filledMnemonicCodes: [
                      ...trainingMaterial.filledMnemonicCodes,
                    ],
                  }
                : undefined,
            }
          : null,
    };
    if (generatedScramble) {
      resetCoordinateSystem();
    }
    emit();
  }

  function beginScramble(
    scramble: string,
    source: ScrambleSource = "manual",
  ): void {
    const requestId = ++scrambleRequestId;
    const trainingMaterial = structuredClone(pendingBldRecommendation);
    const apply = (bldCode: BldSolveCode | null) => {
      if (destroyed || requestId !== scrambleRequestId) {
        return;
      }
      applyScramble(scramble, source, bldCode, null, trainingMaterial);
    };
    try {
      if (state.method === "bld") {
        resetRuntime("generating");
        emit();
        void encodeBldScramble(scramble, pendingBldSettings)
          .then(apply)
          .catch(handleScrambleError);
      } else {
        apply(null);
      }
    } catch (error) {
      handleScrambleError(error);
    }

    function handleScrambleError(error: unknown): void {
      if (destroyed || requestId !== scrambleRequestId) {
        return;
      }
      state = {
        ...state,
        scrambleLoadState: "error",
        errorMessage:
          error instanceof Error ? error.message : "打乱格式无效",
      };
      emit();
    }
  }

  function generateRandomScramble(replaceActiveSession = false): void {
    if (
      (!randomScrambleGenerator &&
        !(state.method === "bld" && options.bldScrambleGenerator)) ||
      (!replaceActiveSession && !canReplaceScramble(state))
    ) {
      return;
    }

    const requestId = ++scrambleRequestId;
    const recommendation = structuredClone(pendingBldRecommendation);
    resetRuntime("generating");
    state = {
      ...state,
      scrambleSource: "random",
      errorMessage: null,
    };
    emit();

    const generation =
      state.method === "bld" && options.bldScrambleGenerator
        ? options.bldScrambleGenerator.generate(
            state.bldFilter,
            pendingBldSettings,
            {
              codeLengthLimit: state.bldCodeLengthLimit,
              ...(state.bldMnemonicPractice ? { mnemonicPractice: structuredClone(state.bldMnemonicPractice) } : {}),
              recommendation,
            },
          )
        : randomScrambleGenerator!.generate().then((scramble) => ({
            scramble,
            filter: "none" as const,
            code: null,
            attemptCount: 1,
          }));

    void generation
      .then((generated) => {
        if (destroyed || requestId !== scrambleRequestId) {
          return;
        }
        applyScramble(
          generated.scramble,
          "random",
          generated.code,
          "trainingCards" in generated ? generated.trainingCards : [],
          recommendation,
        );
      })
      .catch((error: unknown) => {
        if (destroyed || requestId !== scrambleRequestId) {
          return;
        }
        if (
          state.method === "bld" &&
          state.bldCodeLengthLimit < 13 &&
          !state.bldMnemonicPractice &&
          options.bldScrambleGenerator
        ) {
          state = { ...state, bldCodeLengthLimit: 13 };
          notifyBldCodeLengthLimitReset();
          generateRandomScramble(true);
          return;
        }
        state = {
          ...state,
          scrambleLoadState: "error",
          errorMessage:
            error instanceof Error
              ? error.message
              : "无法生成随机打乱",
        };
        emit();
      });
  }

  function startInspection(): void {
    transitionTimer = null;
    state = {
      ...state,
      status: "inspection",
      inspectionStartedAt: performance.now(),
    };
    emit();
  }

  function completeScrambleToken(): void {
    const tokens = state.scrambleTokens.map((token, index) =>
      index === state.scrambleIndex
        ? { ...token, status: "completed" as const }
        : token,
    );
    const nextIndex = state.scrambleIndex + 1;
    state = {
      ...state,
      scrambleTokens: tokens,
      scrambleIndex: nextIndex,
      pendingScrambleMove: null,
      errorMessage: null,
    };

    if (nextIndex >= tokens.length) {
      if (tracker.matchesScramble(state.scramble)) {
        if (tracker.isSolved()) {
          state = {
            ...state,
            status: "ready",
            scrambleLoadState: "error",
            errorMessage: "打乱后的状态已经复原，请更换打乱",
            inputDiagnostics: [
              ...state.inputDiagnostics,
              "initial-state-solved",
            ],
          };
          emit();
          return;
        }
        solveInitialState = tracker.cloneState();
        if (state.method === "cfop") {
          activeCfopCrossColors = [...pendingCfopCrossColors];
          cfopAnalyzer = createCfopAnalyzer(activeCfopCrossColors);
          cfopAnalyzer.initialize(solveInitialState);
        }
        if (manualTimerEnabled) {
          startInspection();
        } else {
          emit();
          transitionTimer = globalThis.setTimeout(startInspection, SCRAMBLE_SETTLE_DELAY_MS);
        }
        return;
      }

      state = {
        ...state,
        status: "correcting",
        errorMessage: "魔方状态与目标打乱不一致，请按提示抵消",
      };
    }

    emit();
  }

  function enterCorrection(deviationMoves: string[]): void {
    const simplified = simplifyMoves(deviationMoves);
    const correctionMoves = calculateCorrection(simplified);
    state = {
      ...state,
      status: "correcting",
      pendingScrambleMove: null,
      deviationMoves: simplified,
      correctionMoves,
      errorMessage:
        correctionMoves.length > 5
          ? "当前偏差超过五步，请点击 Reset 重新开始"
          : null,
    };
    emit();
  }

  function handleScrambleInput(event: MoveInputEvent): void {
    const target = state.scrambleTokens[state.scrambleIndex];
    if (!target) {
      return;
    }

    const decision = matchScrambleInput(
      target.notation,
      event.move,
      state.pendingScrambleMove,
      event.receivedAt,
    );

    if (decision.type === "completed-token") {
      completeScrambleToken();
      return;
    }

    if (decision.type === "pending-token") {
      const tokens = state.scrambleTokens.map((token, index) =>
        index === state.scrambleIndex
          ? { ...token, status: "pending" as const }
          : token,
      );
      state = {
        ...state,
        scrambleTokens: tokens,
        pendingScrambleMove: decision.pending,
      };
      emit();
      return;
    }

    enterCorrection(decision.deviationMoves);
  }

  function expectedCompletedAlg(): string {
    return state.scrambleTokens
      .slice(0, state.scrambleIndex)
      .map((token) => token.notation)
      .join(" ");
  }

  function handleCorrectionInput(event: MoveInputEvent): void {
    const deviationMoves = simplifyMoves([
      ...state.deviationMoves,
      event.move,
    ]);

    const expectedCurrentAlg = state.scrambleTokens
      .slice(0, state.scrambleIndex + 1)
      .map((token) => token.notation)
      .join(" ");
    if (tracker.matchesAlg(expectedCurrentAlg)) {
      const resumeInspection = state.inspectionStartedAt !== null;
      state = {
        ...state,
        status: resumeInspection ? "inspection" : "ready",
        deviationMoves: [],
        correctionMoves: [],
        errorMessage: null,
      };
      if (resumeInspection) {
        emit();
      } else {
        completeScrambleToken();
      }
      return;
    }

    if (tracker.matchesAlg(expectedCompletedAlg())) {
      const tokens = state.scrambleTokens.map((token, index) =>
        index === state.scrambleIndex
          ? { ...token, status: "remaining" as const }
          : token,
      );
      state = {
        ...state,
        status: "ready",
        scrambleTokens: tokens,
        deviationMoves: [],
        correctionMoves: [],
        errorMessage: null,
      };
      emit();
      return;
    }

    enterCorrection(deviationMoves);
  }

  function finishSolve(
    outcome: SolveOutcome,
    solveMoves: SolveSession["solveMoves"],
    durationMs: number,
  ): void {
    if (finishOutcome !== null && finishOutcome !== outcome) {
      return;
    }
    finishOutcome = outcome;
    if (pendingSolvedTimer !== null) {
      globalThis.clearTimeout(pendingSolvedTimer);
      pendingSolvedTimer = null;
    }
    state = {
      ...state,
      durationMs,
      solveMoves,
    };
    let record: SolveRecord;
    if (state.method === "cfop") {
      const colors = activeCfopCrossColors ?? pendingCfopCrossColors;
      let analysis: ReturnType<CfopAnalyzer["finish"]> | undefined;
      if (solveInitialState) {
        const rebuiltAnalyzer = createCfopAnalyzer(colors);
        let rebuiltState = solveInitialState;
        rebuiltAnalyzer.initialize(rebuiltState);
        for (const move of solveMoves) {
          rebuiltState = rebuiltState.applyMove(move.move);
          rebuiltAnalyzer.update(rebuiltState, move);
        }
        analysis = rebuiltAnalyzer.finish();
      } else {
        analysis = cfopAnalyzer?.finish();
      }
      if (!analysis) {
        state = { ...state, errorMessage: "CFOP 分析器未初始化" };
        emit();
        return;
      }
      record = createSolveRecord(state, analysis, outcome, colors);
    } else if (!solveInitialState) {
      state = {
        ...state,
        errorMessage: state.method === "roux" ? "Roux 分析器未初始化" : "BLD 分析器未初始化",
      };
      emit();
      return;
    } else if (state.method === "roux") {
      record = createRouxSolveRecord(
        state,
        analyzeRouxProgress(solveInitialState, solveMoves),
        outcome,
      );
    } else {
      const analysis = analyzeBldProgress({
        initialState: solveInitialState,
        solvedState: tracker.cloneSolvedState(),
        moves: solveMoves,
        durationMs,
        outcome,
        settings: state.bld?.settings ?? pendingBldSettings,
      });
      record = createBldSolveRecord(state, analysis, outcome);
    }
    record.group = recordGroup;
    notifyRecordCreated(record);
    reset();
    void repository
      .save(record)
      .then(() => {
        if (!destroyed) {
          notifyRecordSaved(record);
        }
      })
      .catch((error: unknown) => {
        if (!destroyed) {
          notifyRecordSaveFailed(
            record,
            error instanceof Error
              ? error
              : new Error("记录保存失败"),
          );
        }
      });
  }

  function startSolve(at: number): void {
    state = {
      ...state,
      status: "solving",
      inspectionMs: Math.max(at - (state.inspectionStartedAt ?? at), 0),
      solveStartedAt: at,
    };
  }

  function startManualTimer(at = performance.now()): void {
    if (
      !manualTimerEnabled || destroyed || inputSuspended ||
      !state.inputStreamValid || state.status !== "inspection"
    ) {
      return;
    }
    startSolve(at);
    emit();
  }

  function handleTimedSolveInput(event: MoveInputEvent): void {
    const fittedAt = event.effectiveAt ?? event.receivedAt;
    // The fitted Bluetooth clock can lead the host clock used by the timer.
    const effectiveAt = manualTimerEnabled
      ? Math.min(fittedAt, event.receivedAt)
      : fittedAt;
    if (state.status === "inspection") {
      startSolve(effectiveAt);
    }
    const solveStartedAt = state.solveStartedAt ?? effectiveAt;
    const previousTime = state.solveMoves.at(-1)?.tMs ?? 0;
    const tMs = Math.max(
      effectiveAt - solveStartedAt,
      previousTime,
    );
    const move = {
      index: state.solveMoves.length,
      move: event.move,
      tMs,
      hostReceivedAtMs: event.receivedAt,
      source: event.source,
      sourceTimestampMs: event.sourceTimestampMs,
      sequence: event.sequence,
    };
    const combinedMove = combineDoubleTurn(
      state.solveMoves.at(-1),
      move,
    );
    const logicalMove = combinedMove ?? move;
    const solveMoves = combinedMove
      ? [...state.solveMoves.slice(0, -1), combinedMove]
      : [...state.solveMoves, move];
    if (state.method === "cfop") {
      cfopAnalyzer?.update(tracker.cloneState(), logicalMove);
    }

    state = { ...state, solveMoves };
    emit();
    finishOrWaitForDoubleTurn(logicalMove);
  }

  function finishOrWaitForDoubleTurn(
    lastMove: SolveSession["solveMoves"][number],
  ): void {
    if (
      manualTimerEnabled ||
      finishOutcome !== null ||
      !tracker.isSolved() ||
      state.status !== "solving"
    ) {
      return;
    }
    if (normalizeMove(lastMove.move).amount === 2) {
      finishSolve("completed", state.solveMoves, lastMove.tMs);
      return;
    }
    if (pendingSolvedTimer !== null) {
      globalThis.clearTimeout(pendingSolvedTimer);
    }
    pendingSolvedTimer = globalThis.setTimeout(() => {
      pendingSolvedTimer = null;
      if (!destroyed && state.status === "solving" && tracker.isSolved()) {
        const completedAt = state.solveMoves.at(-1)?.tMs ?? 0;
        finishSolve("completed", state.solveMoves, completedAt);
      }
    }, DOUBLE_TURN_COMBINE_WINDOW_MS);
  }

  function eventWouldCompleteDoubleTurn(
    event: MoveInputEvent,
  ): boolean {
    const previous = state.solveMoves.at(-1);
    if (!previous || state.status !== "solving") {
      return false;
    }
    const effectiveAt = event.effectiveAt ?? event.receivedAt;
    const solveStartedAt = state.solveStartedAt ?? effectiveAt;
    const tMs = Math.max(
      effectiveAt - solveStartedAt,
      previous.tMs,
    );
    return (
      combineDoubleTurn(previous, {
        index: state.solveMoves.length,
        move: event.move,
        tMs,
        hostReceivedAtMs: event.receivedAt,
        source: event.source,
        sourceTimestampMs: event.sourceTimestampMs,
        sequence: event.sequence,
      }) !== null
    );
  }

  function finishPendingSolvedState(): void {
    if (pendingSolvedTimer !== null) {
      globalThis.clearTimeout(pendingSolvedTimer);
      pendingSolvedTimer = null;
    }
    if (state.status === "solving" && tracker.isSolved()) {
      const completedAt = state.solveMoves.at(-1)?.tMs ?? 0;
      finishSolve("completed", state.solveMoves, completedAt);
    }
  }

  function isBluetoothSliceCandidate(event: MoveInputEvent): boolean {
    if (
      event.source !== "bluetooth" &&
      event.source !== "bluetooth-simulator"
    ) {
      return false;
    }
    const move = normalizeMove(event.move);
    return "UDLRFB".includes(move.family) && move.amount !== 2;
  }

  function processInput(
    event: MoveInputEvent,
    animationMoves: readonly string[] = [event.move],
  ): boolean {
    if (
      destroyed ||
      inputSuspended ||
      !state.inputStreamValid ||
      transitionTimer !== null ||
      !["ready", "correcting", "inspection", "solving"].includes(
        state.status,
      ) ||
      (state.status === "ready" &&
        (state.scrambleLoadState !== "ready" ||
          state.scrambleTokens.length === 0))
    ) {
      return false;
    }
    if (
      (state.inputMode === "bluetooth" &&
        event.source !== "bluetooth" &&
        event.source !== "bluetooth-simulator") ||
      (state.inputMode === "keyboard" &&
        event.source === "bluetooth")
    ) {
      return false;
    }

    if (pendingSolvedTimer !== null) {
      if (eventWouldCompleteDoubleTurn(event)) {
        globalThis.clearTimeout(pendingSolvedTimer);
        pendingSolvedTimer = null;
      } else {
        finishPendingSolvedState();
        return false;
      }
    }

    try {
      const statusAtInput = state.status;
      const isScramblePhase =
        statusAtInput === "ready" ||
        statusAtInput === "correcting" ||
        (manualTimerEnabled && statusAtInput === "inspection");
      const move = normalizeMove(event.move);
      if (isScramblePhase && "MSE".includes(move.family)) {
        throw new Error(`打乱阶段不支持中层转动：${event.move}`);
      }
      tracker.applyMove(event.move);

      if (isScramblePhase) {
        if (statusAtInput === "ready") {
          handleScrambleInput(event);
        } else if (statusAtInput === "inspection") {
          enterCorrection([event.move]);
        } else {
          handleCorrectionInput(event);
        }
        for (const animationMove of animationMoves) {
          playerAdapter?.appendMove(
            animationMove,
            SCRAMBLE_TURN_ANIMATION_DURATION_MS,
          );
        }
      } else {
        for (const animationMove of animationMoves) {
          playerAdapter?.appendMove(animationMove);
        }
        handleTimedSolveInput(event);
      }
      return true;
    } catch (error) {
      state = {
        ...state,
        errorMessage:
          error instanceof Error ? error.message : "无法处理该转动",
      };
      emit();
      return false;
    }
  }

  function flushPendingSliceEvent(): void {
    if (pendingSliceTimer !== null) {
      globalThis.clearTimeout(pendingSliceTimer);
      pendingSliceTimer = null;
    }
    const event = pendingSliceEvent;
    pendingSliceEvent = null;
    if (event) {
      processInput(event.mapped, [event.mapped.move]);
    }
  }

  function handleInput(event: MoveInputEvent): void {
    const mappedEvent =
      event.source === "bluetooth" ||
      event.source === "bluetooth-simulator"
        ? bluetoothFaceMapper.mapEvent(event)
        : event;

    if (
      !["inspection", "solving"].includes(state.status) ||
      (manualTimerEnabled && state.status === "inspection") ||
      !isBluetoothSliceCandidate(mappedEvent)
    ) {
      flushPendingSliceEvent();
      processInput(
        mappedEvent,
        [mappedEvent.move],
      );
      return;
    }

    if (pendingSliceEvent) {
      const first = pendingSliceEvent;
      if (pendingSliceTimer !== null) {
        globalThis.clearTimeout(pendingSliceTimer);
        pendingSliceTimer = null;
      }
      pendingSliceEvent = null;
      const combined = combineSimultaneousSliceMoves(
        first.mapped,
        mappedEvent,
      );
      if (combined) {
        if (processInput(combined, [combined.move])) {
          bluetoothFaceMapper.applySliceMove(combined.move);
        }
        return;
      }
      processInput(first.mapped, [first.mapped.move]);
      if (
        destroyed ||
        transitionTimer !== null ||
        !["ready", "correcting", "inspection", "solving"].includes(
          state.status,
        ) ||
        (state.status === "ready" &&
          state.scrambleLoadState !== "ready")
      ) {
        return;
      }
    }

    pendingSliceEvent = {
      mapped: mappedEvent,
    };
    pendingSliceTimer = globalThis.setTimeout(() => {
      pendingSliceTimer = null;
      const pending = pendingSliceEvent;
      pendingSliceEvent = null;
      if (pending) {
        processInput(pending.mapped, [pending.mapped.move]);
      }
    }, SLICE_MOVE_COMBINE_WINDOW_MS);
  }

  function finishAt(outcome: SolveOutcome, at: number): void {
    const elapsedMs = Math.max(
      at - (state.solveStartedAt ?? at),
      state.solveMoves.at(-1)?.tMs ?? 0,
    );
    finishSolve(outcome, state.solveMoves, elapsedMs);
  }

  function stopManualTimer(at = performance.now()): void {
    if (
      !manualTimerEnabled || destroyed || inputSuspended ||
      state.status !== "solving" || finishOutcome !== null
    ) {
      return;
    }
    flushPendingSliceEvent();
    const outcome = state.inputStreamValid && tracker.isSolved() ? "completed" : "dnf";
    finishAt(outcome, at);
  }

  function markDnf(): void {
    if (
      destroyed ||
      (state.status !== "inspection" &&
        state.status !== "solving") ||
      finishOutcome !== null
    ) {
      return;
    }
    finishOutcome = "dnf";
    if (state.status === "inspection") {
      const now = performance.now();
      state = {
        ...state,
        inspectionMs: Math.max(
          now - (state.inspectionStartedAt ?? now),
          0,
        ),
      };
      finishSolve("dnf", [], 0);
      return;
    }
    if (pendingSolvedTimer !== null) {
      globalThis.clearTimeout(pendingSolvedTimer);
      pendingSolvedTimer = null;
    }
    flushPendingSliceEvent();
    if (state.status !== "solving") {
      return;
    }
    if (!manualTimerEnabled && tracker.isSolved()) {
      finishOutcome = null;
      finishSolve(
        "completed",
        state.solveMoves,
        state.solveMoves.at(-1)?.tMs ?? 0,
      );
      return;
    }
    finishAt("dnf", performance.now());
  }

  const controller: SolveSessionController = {
    getState: () => cloneSession(state),
    subscribe(listener) {
      listeners.add(listener);
      listener(cloneSession(state));
      return () => listeners.delete(listener);
    },
    setPlayerAdapter(adapter) {
      playerAdapter = adapter;
      const orientation =
        state.method === "bld"
          ? resolveFixedOrientation(pendingBldSettings.orientation)
          : null;
      adapter?.setPuzzleOrientation?.(orientation?.rotationAlg ?? "");
    },
    setMethod,
    setCfopCrossColors,
    setBldSettings,
    setBldRecommendation,
    setBldFilter,
    setBldCodeLengthLimit,
    setBldMnemonicPractice,
    setRecordGroup,
    setInputSuspended,
    setManualTimerEnabled,
    setInputMode,
    setBluetoothConnection,
    invalidateInputStream,
    beginScramble,
    generateRandomScramble,
    handleInput,
    startManualTimer,
    stopManualTimer,
    markDnf,
    reset,
    destroy() {
      clearTimers();
      scrambleRequestId += 1;
      destroyed = true;
      listeners.clear();
      options.bldScrambleGenerator?.destroy?.();
      playerAdapter = null;
    },
  };

  if (randomScrambleGenerator) {
    generateRandomScramble();
  } else if (
    options.initialMethod ||
    options.initialInputMode ||
    options.initialBldFilter ||
    options.initialBldCodeLengthLimit !== undefined
  ) {
    resetRuntime(state.scrambleLoadState);
  }

  return controller;
}
