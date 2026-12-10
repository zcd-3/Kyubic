import type { CubingPlayerAdapter } from "../cube/cubingPlayerAdapter";
import type { CubeRotation, TimedMove } from "../types/moves";
import type { SolveRecord, SolveStepId } from "../types/records";
import { resolveFixedOrientation } from "../orientation/fixedOrientation";
import { replayAlgorithm, replayMoves } from "./replayMoves";
import {
  buildReplaySegments,
  findReplayMoveIndexByTime,
  realTimeToCubingTime,
  type ReplaySegment,
} from "./replayUtils";

export type PlaybackSpeed = 0.25 | 0.5 | 1 | 1.5 | 2;

export interface ReplayState {
  playing: boolean;
  finished: boolean;
  speed: PlaybackSpeed;
  currentTimeMs: number;
  currentMoveIndex: number;
  durationMs: number;
  recordedDurationMs: number;
  currentStepIndex: number;
}

export interface ReplayController {
  readonly initialRotations: readonly CubeRotation[];
  readonly moves: readonly TimedMove[];
  readonly segments: ReplaySegment[];
  getState(): ReplayState;
  subscribe(listener: (state: ReplayState) => void): () => void;
  play(): void;
  pause(): void;
  togglePlay(): void;
  seekToTime(timeMs: number): void;
  seekToMove(index: number): void;
  seekToStep(stepId: SolveStepId): void;
  previousMove(): void;
  nextMove(): void;
  setSpeed(speed: PlaybackSpeed): void; 
  reset(): void;
  destroy(): void;
}

const UI_FRAME_INTERVAL_MS = 1000 / 30;
const STEP_ANIMATION_MIN_MS = 180;
const STEP_ANIMATION_MAX_MS = 480;

export async function createReplayController(
  adapter: CubingPlayerAdapter,
  record: SolveRecord,
): Promise<ReplayController> {
  adapter.setPuzzleOrientation?.(
    record.bld
      ? resolveFixedOrientation(record.bld.settings.orientation).rotationAlg
      : "",
  );
  const initialRotations = record.initialRotations ?? [];
  adapter.setSetupAlg([record.scramble, ...initialRotations].join(" "));
  const moves = replayMoves(record);
  adapter.setAlg(replayAlgorithm(record, moves));
  adapter.pause();
  const segments = buildReplaySegments(
    moves,
    await adapter.getIndexer(),
  );
  const recordedDurationMs = Math.max(
    record.durationMs,
    moves.at(-1)?.tMs ?? 0,
  );
  const durationMs = Math.max(
    recordedDurationMs,
    ...segments.map((segment) => segment.realEndMs),
  );
  const listeners = new Set<(state: ReplayState) => void>();
  const state: ReplayState = {
    playing: false,
    finished: false,
    speed: 1,
    currentTimeMs: 0,
    currentMoveIndex: findReplayMoveIndexByTime(segments, 0),
    durationMs,
    recordedDurationMs,
    currentStepIndex: -1,
  };
  let frameId: number | null = null;
  let lastFrameTimeMs: number | null = null;
  let lastUiFrameTimeMs = Number.NEGATIVE_INFINITY;
  let lastCubingTimeMs: number | null = null;
  let destroyed = false;

  function emit(): void {
    const snapshot = { ...state };
    listeners.forEach((listener) => listener(snapshot));
  }

  function stopFrame(): void {
    if (frameId !== null) {
      cancelAnimationFrame(frameId);
      frameId = null;
    }
  }

  function applyTime(
    timeMs: number,
    notify: boolean,
    selectedMove?: ReplaySegment,
  ): void {
    const clamped = Math.min(Math.max(timeMs, 0), durationMs);
    state.currentTimeMs = clamped;
    state.currentMoveIndex = selectedMove?.moveIndex ?? findReplayMoveIndexByTime(
      segments,
      clamped,
    );
    state.currentStepIndex = record.steps.findIndex(
      (step, index) => {
        if (step.skipped) {
          return false;
        }
        const next = record.steps
          .slice(index + 1)
          .find((candidate) => !candidate.skipped);
        return (
          clamped >= step.startMs &&
          (next ? clamped < next.startMs : clamped < durationMs)
        );
      },
    );
    state.finished = clamped >= durationMs;
    const cubingTimeMs = selectedMove?.cubingEndMs ?? realTimeToCubingTime(clamped, segments);

    if (
      lastCubingTimeMs === null ||
      Math.abs(cubingTimeMs - lastCubingTimeMs) > 0.01
    ) {
      adapter.setTimestamp(cubingTimeMs);
      lastCubingTimeMs = cubingTimeMs;
    }

    if (notify) {
      emit();
    }
  }

  function seekToTime(timeMs: number): void {
    if (!destroyed) {
      applyTime(timeMs, true);
    }
  }

  function animateToTime(timeMs: number): void {
    if (destroyed) {
      return;
    }
    stopFrame();
    adapter.pause();
    lastFrameTimeMs = null;
    const fromTimeMs = state.currentTimeMs;
    const targetTimeMs = Math.min(Math.max(timeMs, 0), durationMs);
    const distance = Math.abs(targetTimeMs - fromTimeMs);
    if (distance <= 0.5) {
      state.playing = false;
      applyTime(targetTimeMs, true);
      return;
    }
    const animationDurationMs = Math.min(
      Math.max(distance * 0.45, STEP_ANIMATION_MIN_MS),
      STEP_ANIMATION_MAX_MS,
    );
    const startedAt = performance.now();

    const animateFrame = (nowMs: number): void => {
      if (destroyed || !state.playing) {
        return;
      }
      const linearProgress = Math.min(
        Math.max((nowMs - startedAt) / animationDurationMs, 0),
        1,
      );
      const easedProgress =
        linearProgress < 0.5
          ? 2 * linearProgress * linearProgress
          : 1 -
            Math.pow(-2 * linearProgress + 2, 2) / 2;
      const finished = linearProgress >= 1;
      applyTime(
        fromTimeMs +
          (targetTimeMs - fromTimeMs) * easedProgress,
        true,
      );
      if (finished) {
        frameId = null;
        state.playing = false;
        emit();
        return;
      }
      frameId = requestAnimationFrame(animateFrame);
    };

    state.playing = true;
    state.finished = false;
    emit();
    frameId = requestAnimationFrame(animateFrame);
  }

  function frame(nowMs: number): void {
    if (destroyed || !state.playing) {
      return;
    }
    if (lastFrameTimeMs === null) {
      lastFrameTimeMs = nowMs;
    }
    const nextTimeMs = Math.min(
      state.currentTimeMs +
        (nowMs - lastFrameTimeMs) * state.speed,
      durationMs,
    );
    lastFrameTimeMs = nowMs;
    const shouldUpdateUi =
      nowMs - lastUiFrameTimeMs >= UI_FRAME_INTERVAL_MS ||
      nextTimeMs >= durationMs;
    applyTime(nextTimeMs, shouldUpdateUi);
    if (shouldUpdateUi) {
      lastUiFrameTimeMs = nowMs;
    }

    if (nextTimeMs >= durationMs) {
      state.playing = false;
      stopFrame();
      emit();
      return;
    }
    frameId = requestAnimationFrame(frame);
  }

  function pause(): void {
    stopFrame();
    lastFrameTimeMs = null;
    state.playing = false;
    adapter.pause();
    emit();
  }

  function play(): void {
    if (state.playing || destroyed) {
      return;
    }
    if (state.finished) {
      applyTime(0, true);
    }
    state.playing = true;
    state.finished = false;
    lastFrameTimeMs = null;
    lastUiFrameTimeMs = Number.NEGATIVE_INFINITY;
    frameId = requestAnimationFrame(frame);
    emit();
  }

  function seekToMove(index: number): void {
    if (destroyed) {
      return;
    }
    pause();
    if (index < 0) {
      seekToTime(0);
      return;
    }
    const segment = segments[Math.min(index, segments.length - 1)];
    applyTime(segment?.realEndMs ?? 0, true, segment);
  }

  function seekToStep(stepId: SolveStepId): void {
    const step = record.steps.find((item) => item.id === stepId);
    if (!step || step.skipped) {
      return;
    }
    pause();
    seekToTime(step.startMs);
  }

  function previousMove(): void {
    const previousBoundary = [...segments]
      .reverse()
      .find(
        (segment) =>
          segment.realEndMs < state.currentTimeMs - 1,
      );
    animateToTime(previousBoundary?.realEndMs ?? 0);
  }

  function nextMove(): void {
    const nextBoundary = segments.find(
      (segment) =>
        segment.realEndMs > state.currentTimeMs + 1,
    );
    animateToTime(nextBoundary?.realEndMs ?? state.currentTimeMs);
  }

  applyTime(0, false);

  return {
    initialRotations,
    moves,
    segments,
    getState: () => ({ ...state }),
    subscribe(listener) {
      listeners.add(listener);
      listener({ ...state });
      return () => listeners.delete(listener);
    },
    play,
    pause,
    togglePlay() {
      if (state.playing) {
        pause();
      } else {
        play();
      }
    },
    seekToTime,
    seekToMove,
    seekToStep,
    previousMove,
    nextMove,
    setSpeed(speed) {
      state.speed = speed;
      emit();
    },
    reset() {
      pause();
      seekToTime(0);
    },
    destroy() {
      destroyed = true;
      stopFrame();
      listeners.clear();
      adapter.destroy();
    },
  };
}
