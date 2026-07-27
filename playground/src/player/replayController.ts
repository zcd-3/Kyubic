import type { TwistyPlayer } from "cubing/twisty";
import {
  buildReplaySegments,
  realTimeToCubingTime,
} from "../domain/timeline";
import type {
  PlaybackSpeed,
  ReplayData,
  ReplaySegment,
} from "../domain/replayTypes";

export type ReplayStatus = "idle" | "playing" | "paused" | "finished";

export interface ReplayControllerState {
  status: ReplayStatus;
  realTimeMs: number;
  speed: PlaybackSpeed;
}

export interface ReplayController {
  readonly segments: ReplaySegment[];
  readonly totalTimeMs: number;
  getState(): ReplayControllerState;
  subscribe(listener: (state: ReplayControllerState) => void): () => void;
  play(): void;
  pause(): void;
  restart(): void;
  seekToRealTime(targetRealTimeMs: number): void;
  setSpeed(speed: PlaybackSpeed): void;
  previousMove(): void;
  nextMove(): void;
  destroy(): void;
}

const EPSILON_MS = 1;
const UI_FRAME_INTERVAL_MS = 1000 / 30;

export async function createReplayController(
  player: TwistyPlayer,
  replay: ReplayData,
): Promise<ReplayController> {
  const indexer = await player.experimentalModel.indexer.get();
  const segments = buildReplaySegments(replay.moves, {
    indexToMoveStartTimestamp: (index) =>
      Number(indexer.indexToMoveStartTimestamp(index)),
    moveDuration: (index) => Number(indexer.moveDuration(index)),
  });
  const totalTimeMs = replay.moves[replay.moves.length - 1].timestampMs;
  const listeners = new Set<(state: ReplayControllerState) => void>();
  const state: ReplayControllerState = {
    status: "idle",
    realTimeMs: 0,
    speed: 1,
  };

  let animationFrameId: number | null = null;
  let lastFrameTimeMs: number | null = null;
  let lastUiFrameTimeMs = Number.NEGATIVE_INFINITY;
  let lastCubingTimeMs: number | null = null;
  let destroyed = false;

  function emit(): void {
    const snapshot = { ...state };
    listeners.forEach((listener) => listener(snapshot));
  }

  function stopAnimationFrame(): void {
    if (animationFrameId !== null) {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }
  }

  function applyRealTime(
    targetRealTimeMs: number,
    notifyListeners: boolean,
  ): void {
    if (destroyed) {
      return;
    }

    const clampedTimeMs = Math.min(
      Math.max(targetRealTimeMs, 0),
      totalTimeMs,
    );

    state.realTimeMs = clampedTimeMs;
    const cubingTimeMs = realTimeToCubingTime(clampedTimeMs, segments);

    if (
      lastCubingTimeMs === null ||
      Math.abs(cubingTimeMs - lastCubingTimeMs) > 0.01
    ) {
      player.timestamp = cubingTimeMs;
      lastCubingTimeMs = cubingTimeMs;
    }

    if (notifyListeners) {
      emit();
    }
  }

  function seekToRealTime(targetRealTimeMs: number): void {
    applyRealTime(targetRealTimeMs, true);
  }

  function frame(nowMs: number): void {
    if (destroyed || state.status !== "playing") {
      return;
    }

    if (lastFrameTimeMs === null) {
      lastFrameTimeMs = nowMs;
    }

    const wallClockDeltaMs = nowMs - lastFrameTimeMs;
    lastFrameTimeMs = nowMs;
    const nextRealTimeMs = Math.min(
      state.realTimeMs + wallClockDeltaMs * state.speed,
      totalTimeMs,
    );

    const shouldUpdateUi =
      nowMs - lastUiFrameTimeMs >= UI_FRAME_INTERVAL_MS ||
      nextRealTimeMs >= totalTimeMs;
    applyRealTime(nextRealTimeMs, shouldUpdateUi);
    if (shouldUpdateUi) {
      lastUiFrameTimeMs = nowMs;
    }

    if (nextRealTimeMs >= totalTimeMs) {
      stopAnimationFrame();
      lastFrameTimeMs = null;
      state.status = "finished";
      emit();
      return;
    }

    animationFrameId = requestAnimationFrame(frame);
  }

  function play(): void {
    if (destroyed || state.status === "playing") {
      return;
    }

    if (state.realTimeMs >= totalTimeMs) {
      seekToRealTime(0);
    }

    player.pause();
    state.status = "playing";
    lastFrameTimeMs = null;
    lastUiFrameTimeMs = Number.NEGATIVE_INFINITY;
    animationFrameId = requestAnimationFrame(frame);
    emit();
  }

  function pause(): void {
    if (destroyed) {
      return;
    }

    stopAnimationFrame();
    lastFrameTimeMs = null;
    state.status = "paused";
    emit();
  }

  function restart(): void {
    pause();
    seekToRealTime(0);
    state.status = "idle";
    emit();
  }

  function setSpeed(speed: PlaybackSpeed): void {
    if (destroyed) {
      return;
    }

    state.speed = speed;
    emit();
  }

  function previousMove(): void {
    pause();
    const exactTimestamp = replay.moves.some(
      (move) => Math.abs(move.timestampMs - state.realTimeMs) <= EPSILON_MS,
    );
    const candidates = replay.moves.filter((move) =>
      exactTimestamp
        ? move.timestampMs < state.realTimeMs - EPSILON_MS
        : move.timestampMs <= state.realTimeMs,
    );
    const target = candidates.at(-1)?.timestampMs ?? 0;
    seekToRealTime(target);
  }

  function nextMove(): void {
    pause();
    const target = replay.moves.find(
      (move) => move.timestampMs > state.realTimeMs + EPSILON_MS,
    );
    seekToRealTime(target?.timestampMs ?? totalTimeMs);
  }

  function subscribe(
    listener: (nextState: ReplayControllerState) => void,
  ): () => void {
    listeners.add(listener);
    listener({ ...state });
    return () => listeners.delete(listener);
  }

  function destroy(): void {
    stopAnimationFrame();
    destroyed = true;
    listeners.clear();
  }

  seekToRealTime(0);

  return {
    segments,
    totalTimeMs,
    getState: () => ({ ...state }),
    subscribe,
    play,
    pause,
    restart,
    seekToRealTime,
    setSpeed,
    previousMove,
    nextMove,
    destroy,
  };
}
