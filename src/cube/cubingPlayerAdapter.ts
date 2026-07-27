import { TwistyPlayer } from "cubing/twisty";
import {
  cubingDurationForMove,
  LiveMoveTimeline,
  moveProgressToCubingTimestamp,
} from "./liveMoveTimeline";

export interface CubingMoveIndexer {
  indexToMoveStartTimestamp(index: number): number;
  moveDuration(index: number): number;
}

export interface CubingPlayerAdapter {
  mount(container: HTMLElement): void;
  setSetupAlg(alg: string): void;
  setAlg(alg: string): void;
  appendMove(move: string): void;
  getPendingAnimationDurationMs(): number;
  setTimestamp(timestampMs: number): void;
  getIndexer(): Promise<CubingMoveIndexer>;
  pause(): void;
  resetToSolved(): void;
  destroy(): void;
}

export function createCubingPlayerAdapter(): CubingPlayerAdapter {
  const player = new TwistyPlayer({
    puzzle: "3x3x3",
    visualization: "3D",
    background: "none",
    controlPanel: "none",
    hintFacelets: "none",
    experimentalDragInput: "auto",
    experimentalMovePressInput: "none",
    cameraLatitude: 25,
    cameraLongitude: 30,
  });
  let mountedContainer: HTMLElement | null = null;
  let liveMoves: string[] = [];
  let liveMoveDurations: number[] = [];
  let liveFrameId: number | null = null;
  const liveTimeline = new LiveMoveTimeline();

  function cancelLiveAnimation(): void {
    if (liveFrameId !== null) {
      cancelAnimationFrame(liveFrameId);
      liveFrameId = null;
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

  return {
    mount(container) {
      mountedContainer = container;
      container.replaceChildren(player);
    },
    setSetupAlg(alg) {
      resetLiveTimeline();
      player.pause();
      player.experimentalSetupAlg = alg;
      player.alg = "";
      player.jumpToStart({ flash: false });
    },
    setAlg(alg) {
      resetLiveTimeline();
      player.pause();
      player.alg = alg;
    },
    appendMove(move) {
      player.pause();
      liveMoves.push(move);
      liveMoveDurations.push(cubingDurationForMove(move));
      liveTimeline.appendMove(performance.now());
      player.alg = liveMoves.join(" ");
      player.timestamp = moveProgressToCubingTimestamp(
        liveTimeline.getProgress(),
        liveMoveDurations,
      );

      if (liveFrameId === null) {
        liveFrameId = requestAnimationFrame(drawLiveFrame);
      }
    },
    getPendingAnimationDurationMs() {
      return liveTimeline.getPendingDurationMs();
    },
    setTimestamp(timestampMs) {
      player.timestamp = timestampMs;
    },
    async getIndexer() {
      const indexer = await player.experimentalModel.indexer.get();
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
      player.pause();
      player.experimentalSetupAlg = "";
      player.alg = "";
      player.jumpToStart({ flash: false });
    },
    destroy() {
      resetLiveTimeline();
      player.pause();
      player.remove();
      mountedContainer?.replaceChildren();
      mountedContainer = null;
    },
  };
}
