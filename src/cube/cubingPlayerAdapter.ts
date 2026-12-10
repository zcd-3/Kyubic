import { TwistyPlayer } from "cubing/twisty";
import { createCubeOrientationView } from "./cubeOrientationView";
import {
  cubingDurationForMove,
  expandMoveForAnimation,
  LiveMoveTimeline,
  moveProgressToCubingTimestamp,
} from "./liveMoveTimeline";
import {
  captureCameraViewReset,
  installUnboundedCameraControls,
  type UnboundedCamera,
} from "./unboundedCameraControls";
import {
  SCRAMBLE_ANIMATION_MAX_BACKLOG_MS,
  TURN_ANIMATION_DURATION_MS,
} from "../timing/animationTiming";
import type { CubeQuaternion } from "../types/input";

export interface CubingMoveIndexer {
  indexToMoveStartTimestamp(index: number): number;
  moveDuration(index: number): number;
}

export interface CubingPlayerAdapter {
  mount(container: HTMLElement): void;
  resetView?(): void;
  setPuzzleOrientation?(alg: string): void;
  setSetupAlg(alg: string): void;
  setAlg(alg: string): void;
  appendMove(move: string, animationDurationMs?: number): void;
  getPendingAnimationDurationMs(): number;
  setTimestamp(timestampMs: number): void;
  getIndexer(): Promise<CubingMoveIndexer>;
  pause(): void;
  resetToSolved(): void;
  destroy(): void;
}

export interface LiveCubingPlayerAdapter extends CubingPlayerAdapter {
  calibrateOrientation(orientation: CubeQuaternion): CubeQuaternion | null;
  updateOrientation(orientation: CubeQuaternion): void;
  clearOrientationCalibration(): void;
}

export function createCubingPlayerAdapter(): LiveCubingPlayerAdapter {
  const player = new TwistyPlayer({
    puzzle: "3x3x3",
    background: "none",
    controlPanel: "none",
    hintFacelets: "none",
    experimentalDragInput: "none",
  });
  let mountedContainer: HTMLElement | null = null;
  let liveMoves: string[] = [];
  let liveMoveDurations: number[] = [];
  let logicalMoveRanges:
    | Array<{ startAnimationIndex: number; animationCount: number }>
    | null = null;
  let liveFrameId: number | null = null;
  let liveAlgUpdateFrameId: number | null = null;
  let removeCameraControls: (() => void) | null = null;
  let resetCameraView: (() => void) | null = null;
  let orientationView: ReturnType<typeof createCubeOrientationView> = null;
  let watchingPuzzleRenders = false;
  let destroyed = false;
  let orientationAlg = "";
  const liveTimeline = new LiveMoveTimeline();

  function orientedSetup(alg: string): string {
    return [orientationAlg, alg].filter(Boolean).join(" ");
  }

  async function attachCameraControls(): Promise<void> {
    const puzzle = await player.experimentalCurrentThreeJSPuzzleObject();
    if (destroyed) {
      return;
    }
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const vantages = await player.experimentalCurrentVantages();
    for (const vantage of vantages) {
      const camera = await vantage.camera();
      if (destroyed) {
        return;
      }
      orientationView = createCubeOrientationView(puzzle, () =>
        vantage.scheduleRender(),
      );
      resetCameraView = captureCameraViewReset(
        camera as unknown as UnboundedCamera,
        () => vantage.scheduleRender(),
      );
      removeCameraControls = installUnboundedCameraControls(
        player,
        camera as unknown as UnboundedCamera,
        () => vantage.scheduleRender(),
      );
      return;
    }
    throw new Error("3D camera is not available");
  }

  function cancelLiveAnimation(): void {
    if (liveFrameId !== null) {
      cancelAnimationFrame(liveFrameId);
      liveFrameId = null;
    }
    if (liveAlgUpdateFrameId !== null) {
      cancelAnimationFrame(liveAlgUpdateFrameId);
      liveAlgUpdateFrameId = null;
    }
  }

  function resetLiveTimeline(): void {
    cancelLiveAnimation();
    liveMoves = [];
    liveMoveDurations = [];
    liveTimeline.reset();
  }

  function drawLiveFrame(nowMs: number): void {
    const progress = liveTimeline.advance(nowMs);
    player.timestamp = moveProgressToCubingTimestamp(
      progress,
      liveMoveDurations,
    );

    if (liveTimeline.hasPending()) {
      liveFrameId = requestAnimationFrame(drawLiveFrame);
    } else {
      liveFrameId = null;
    }
  }

  function scheduleLiveAlgUpdate(): void {
    if (liveAlgUpdateFrameId !== null) {
      return;
    }
    liveAlgUpdateFrameId = requestAnimationFrame(() => {
      liveAlgUpdateFrameId = null;
      if (destroyed) {
        return;
      }
      player.alg = liveMoves.join(" ");
      player.timestamp = moveProgressToCubingTimestamp(
        liveTimeline.getProgress(),
        liveMoveDurations,
      );
      if (liveFrameId === null) {
        liveFrameId = requestAnimationFrame(drawLiveFrame);
      }
    });
  }

  return {
    mount(container) {
      mountedContainer = container;
      container.replaceChildren(player);
      void attachCameraControls();
    },
    resetView() {
      if (!orientationView?.calibrated) {
        resetCameraView?.();
      }
    },
    calibrateOrientation(orientation) {
      if (!orientationView) {
        return null;
      }
      const alignment = orientationView.calibrate(orientation);
      if (!watchingPuzzleRenders) {
        watchingPuzzleRenders = true;
        void player.experimentalCurrentThreeJSPuzzleObject(() =>
          orientationView?.refresh(),
        );
      }
      return alignment;
    },
    updateOrientation(orientation) {
      orientationView?.update(orientation);
    },
    clearOrientationCalibration() {
      orientationView?.clear();
    },
    setPuzzleOrientation(alg) {
      orientationAlg = alg.trim();
      resetLiveTimeline();
      logicalMoveRanges = null;
      player.pause();
      player.experimentalSetupAlg = orientationAlg;
      player.alg = "";
      player.jumpToStart({ flash: false });
    },
    setSetupAlg(alg) {
      resetLiveTimeline();
      logicalMoveRanges = null;
      player.pause();
      player.experimentalSetupAlg = orientedSetup(alg);
      player.alg = "";
      player.jumpToStart({ flash: false });
    },
    setAlg(alg) {
      resetLiveTimeline();
      player.pause();
      const logicalMoves = alg.trim().split(/\s+/).filter(Boolean);
      const animationMoves: string[] = [];
      logicalMoveRanges = logicalMoves.map((move) => {
        const expanded = expandMoveForAnimation(move);
        const range = {
          startAnimationIndex: animationMoves.length,
          animationCount: expanded.length,
        };
        animationMoves.push(...expanded);
        return range;
      });
      player.alg = animationMoves.join(" ");
    },
    appendMove(move, animationDurationMs) {
      player.pause();
      const animationMoves = expandMoveForAnimation(move);
      const nowMs = performance.now();
      const durationPerAnimationMove =
        (animationDurationMs ?? TURN_ANIMATION_DURATION_MS) /
        animationMoves.length;
      for (const animationMove of animationMoves) {
        liveMoves.push(animationMove);
        liveMoveDurations.push(cubingDurationForMove(animationMove));
        liveTimeline.appendMove(nowMs, durationPerAnimationMove);
      }
      if (animationDurationMs !== undefined) {
        liveTimeline.limitPendingDuration(
          SCRAMBLE_ANIMATION_MAX_BACKLOG_MS,
        );
      }
      scheduleLiveAlgUpdate();
    },
    getPendingAnimationDurationMs() {
      return liveTimeline.getPendingDurationMs();
    },
    setTimestamp(timestampMs) {
      player.timestamp = timestampMs;
    },
    async getIndexer() {
      const indexer = await player.experimentalModel.indexer.get();
      const ranges = logicalMoveRanges;
      if (ranges) {
        return {
          indexToMoveStartTimestamp: (index) => {
            const range = ranges[index];
            return range
              ? Number(
                  indexer.indexToMoveStartTimestamp(
                    range.startAnimationIndex,
                  ),
                )
              : 0;
          },
          moveDuration: (index) => {
            const range = ranges[index];
            if (!range) {
              return 0;
            }
            let duration = 0;
            for (
              let offset = 0;
              offset < range.animationCount;
              offset += 1
            ) {
              duration += Number(
                indexer.moveDuration(range.startAnimationIndex + offset),
              );
            }
            return duration;
          },
        };
      }
      return {
        indexToMoveStartTimestamp: (index) =>
          Number(indexer.indexToMoveStartTimestamp(index)),
        moveDuration: (index) => Number(indexer.moveDuration(index)),
      };
    },
    pause() {
      player.pause();
    },
    resetToSolved() {
      resetLiveTimeline();
      logicalMoveRanges = null;
      player.pause();
      player.experimentalSetupAlg = orientationAlg;
      player.alg = "";
      player.jumpToStart({ flash: false });
    },
    destroy() {
      destroyed = true;
      orientationView = null;
      removeCameraControls?.();
      removeCameraControls = null;
      resetCameraView = null;
      resetLiveTimeline();
      player.pause();
      player.remove();
      mountedContainer?.replaceChildren();
      mountedContainer = null;
    },
  };
}
