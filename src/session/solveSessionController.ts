import type { CubeStateTracker } from "../cube/cubeStateTracker";
import type { CubingPlayerAdapter } from "../cube/cubingPlayerAdapter";
import { normalizeMove } from "../cube/moveNormalizer";
import { createSolveRecord } from "../records/createSolveRecord";
import type { SolveRepository } from "../records/SolveRepository";
import {
  calculateCorrection,
  simplifyMoves,
} from "../scramble/correctionCalculator";
import {
  matchScrambleInput,
} from "../scramble/scrambleMatcher";
import { parseScramble } from "../scramble/scrambleParser";
import type { MoveInputEvent } from "../types/moves";
import type { SolveMethod, SolveRecord } from "../types/records";
import type { SolveSession } from "../types/session";
import {
  cloneSession,
  createInitialSession,
} from "./SolveSession";
import {
  FINISH_ANIMATION_BUFFER_MS,
  TURN_ANIMATION_DURATION_MS,
} from "../timing/animationTiming";

export interface SolveSessionController {
  getState(): SolveSession;
  subscribe(listener: (state: SolveSession) => void): () => void;
  setPlayerAdapter(adapter: CubingPlayerAdapter | null): void;
  setMethod(method: SolveMethod): void;
  beginScramble(scramble: string): void;
  handleInput(event: MoveInputEvent): void;
  reset(): void;
  destroy(): void;
}

export const FINISH_ANIMATION_DELAY_MS =
  TURN_ANIMATION_DURATION_MS + FINISH_ANIMATION_BUFFER_MS;

export function createSolveSessionController(
  tracker: CubeStateTracker,
  repository: SolveRepository,
  onFinish: (record: SolveRecord) => void,
): SolveSessionController {
  let state = createInitialSession();
  let playerAdapter: CubingPlayerAdapter | null = null;
  let countdownTimer: number | null = null;
  let transitionTimer: number | null = null;
  let destroyed = false;
  const listeners = new Set<(next: SolveSession) => void>();

  function emit(): void {
    const snapshot = cloneSession(state);
    listeners.forEach((listener) => listener(snapshot));
  }

  function clearTimers(): void {
    if (countdownTimer !== null) {
      globalThis.clearTimeout(countdownTimer);
      countdownTimer = null;
    }
    if (transitionTimer !== null) {
      globalThis.clearTimeout(transitionTimer);
      transitionTimer = null;
    }
  }

  function reset(): void {
    clearTimers();
    tracker.reset();
    playerAdapter?.resetToSolved();
    state = createInitialSession();
    emit();
  }

  function setMethod(method: SolveMethod): void {
    if (state.status !== "ready") {
      return;
    }
    state = { ...state, method };
    emit();
  }

  function beginScramble(scramble: string): void {
    clearTimers();
    const tokens = parseScramble(scramble);
    tracker.reset();
    playerAdapter?.resetToSolved();
    state = {
      ...createInitialSession(),
      method: state.method,
      status: "scrambling",
      scramble: tokens.map((token) => token.notation).join(" "),
      scrambleTokens: tokens,
    };
    emit();
  }

  function scheduleCountdown(): void {
    transitionTimer = globalThis.setTimeout(() => {
      transitionTimer = null;
      startCountdown(3);
    }, 260);
  }

  function startCountdown(value: number): void {
    state = {
      ...state,
      status: "countdown",
      countdownValue: value,
      pendingScrambleMove: null,
    };
    emit();

    countdownTimer = globalThis.setTimeout(() => {
      countdownTimer = null;
      if (value > 1) {
        startCountdown(value - 1);
        return;
      }

      state = {
        ...state,
        status: "inspection",
        countdownValue: null,
        inspectionStartedAt: performance.now(),
      };
      emit();
    }, 1000);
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
        emit();
        scheduleCountdown();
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

    if (tracker.matchesAlg(expectedCompletedAlg())) {
      const tokens = state.scrambleTokens.map((token, index) =>
        index === state.scrambleIndex
          ? { ...token, status: "remaining" as const }
          : token,
      );
      state = {
        ...state,
        status: "scrambling",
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
    solveMoves: SolveSession["solveMoves"],
    durationMs: number,
  ): void {
    state = {
      ...state,
      status: "finished",
      durationMs,
      solveMoves,
    };
    const record = createSolveRecord(state);
    emit();
    void repository.save(record);
    const pendingAnimationMs =
      playerAdapter?.getPendingAnimationDurationMs() ??
      TURN_ANIMATION_DURATION_MS;
    transitionTimer = globalThis.setTimeout(() => {
      transitionTimer = null;
      if (!destroyed && state.status === "finished") {
        onFinish(record);
      }
    }, Math.ceil(pendingAnimationMs) + FINISH_ANIMATION_BUFFER_MS);
  }

  function handleTimedSolveInput(event: MoveInputEvent): void {
    if (state.status === "inspection") {
      const inspectionStartedAt =
        state.inspectionStartedAt ?? event.receivedAt;
      const firstMove = {
        index: 0,
        move: event.move,
        tMs: 0,
        source: event.source,
        sourceTimestampMs: event.sourceTimestampMs,
        sequence: event.sequence,
      };
      state = {
        ...state,
        status: "solving",
        inspectionMs: Math.max(
          event.receivedAt - inspectionStartedAt,
          0,
        ),
        solveStartedAt: event.receivedAt,
        solveMoves: [firstMove],
      };

      if (tracker.isSolved()) {
        finishSolve([firstMove], 0);
      } else {
        emit();
      }
      return;
    }

    const solveStartedAt = state.solveStartedAt ?? event.receivedAt;
    const previousTime = state.solveMoves.at(-1)?.tMs ?? 0;
    const tMs = Math.max(
      event.receivedAt - solveStartedAt,
      previousTime,
    );
    const move = {
      index: state.solveMoves.length,
      move: event.move,
      tMs,
      source: event.source,
      sourceTimestampMs: event.sourceTimestampMs,
      sequence: event.sequence,
    };
    const solveMoves = [...state.solveMoves, move];

    if (tracker.isSolved()) {
      finishSolve(solveMoves, tMs);
    } else {
      state = { ...state, solveMoves };
      emit();
    }
  }

  function handleInput(event: MoveInputEvent): void {
    if (
      destroyed ||
      transitionTimer !== null ||
      !["scrambling", "correcting", "inspection", "solving"].includes(
        state.status,
      )
    ) {
      return;
    }

    try {
      normalizeMove(event.move);
      tracker.applyMove(event.move);
      playerAdapter?.appendMove(event.move);

      if (state.status === "scrambling") {
        handleScrambleInput(event);
      } else if (state.status === "correcting") {
        handleCorrectionInput(event);
      } else {
        handleTimedSolveInput(event);
      }
    } catch (error) {
      state = {
        ...state,
        errorMessage:
          error instanceof Error ? error.message : "无法处理该转动",
      };
      emit();
    }
  }

  return {
    getState: () => cloneSession(state),
    subscribe(listener) {
      listeners.add(listener);
      listener(cloneSession(state));
      return () => listeners.delete(listener);
    },
    setPlayerAdapter(adapter) {
      playerAdapter = adapter;
    },
    setMethod,
    beginScramble,
    handleInput,
    reset,
    destroy() {
      clearTimers();
      destroyed = true;
      listeners.clear();
      playerAdapter = null;
    },
  };
}
