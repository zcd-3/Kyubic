import { TwistyPlayer } from "cubing/twisty";
import type { AnalysisCandidate } from "../analysis/analysisTypes";
import {
  installUnboundedCameraControls,
  type UnboundedCamera,
} from "../cube/unboundedCameraControls";
import {
  createKeyPieceStickeringMask,
  FULL_ANALYSIS_STICKERING_MASK,
} from "./analysisStickering";

export interface AnalysisPlaybackState {
  currentStep: number;
  totalSteps: number;
  progress: number;
  playing: boolean;
  ready: boolean;
}

export interface AnalysisPlayerAdapter {
  mount(container: HTMLElement): void;
  show(candidate: AnalysisCandidate, play: boolean): void;
  setKeyPiecesOnly(enabled: boolean): void;
  subscribe(
    listener: (state: AnalysisPlaybackState) => void,
  ): () => void;
  seekToProgress(progress: number): void;
  previousStep(): void;
  nextStep(): void;
  destroy(): void;
}

const INITIAL_PLAYBACK_STATE: AnalysisPlaybackState = {
  currentStep: 0,
  totalSteps: 0,
  progress: 0,
  playing: false,
  ready: false,
};

const STEP_ANIMATION_MIN_MS = 180;
const STEP_ANIMATION_MAX_MS = 480;

export function createAnalysisPlayerAdapter(): AnalysisPlayerAdapter {
  const player = new TwistyPlayer({
    puzzle: "3x3x3",
    background: "none",
    controlPanel: "none",
    hintFacelets: "none",
    experimentalDragInput: "none",
    tempoScale: 0.9,
  });
  let mountedContainer: HTMLElement | null = null;
  let removeCameraControls: (() => void) | null = null;
  let playbackState = { ...INITIAL_PLAYBACK_STATE };
  let moveEndTimestamps: number[] = [];
  let durationMs = 0;
  let showVersion = 0;
  let stepAnimationFrameId: number | null = null;
  let autoPlaying = false;
  let destroyed = false;
  let currentCandidate: AnalysisCandidate | null = null;
  let keyPiecesOnly = false;
  const listeners = new Set<
    (state: AnalysisPlaybackState) => void
  >();

  function emit(): void {
    const snapshot = { ...playbackState };
    listeners.forEach((listener) => listener(snapshot));
  }

  function completedStepsAt(timestampMs: number): number {
    return moveEndTimestamps.filter(
      (moveEnd) => moveEnd <= timestampMs + 0.5,
    ).length;
  }

  function cancelStepAnimation(): void {
    if (stepAnimationFrameId !== null) {
      cancelAnimationFrame(stepAnimationFrameId);
      stepAnimationFrameId = null;
    }
  }

  function applyStickering(): void {
    player.experimentalStickeringMaskOrbits =
      keyPiecesOnly && currentCandidate
        ? createKeyPieceStickeringMask(currentCandidate)
        : FULL_ANALYSIS_STICKERING_MASK;
  }

  function applyTimestamp(
    timestampMs: number,
    playing = false,
  ): void {
    const clamped = Math.min(Math.max(timestampMs, 0), durationMs);
    player.timestamp = clamped;
    playbackState = {
      ...playbackState,
      currentStep: completedStepsAt(clamped),
      progress: durationMs > 0 ? clamped / durationMs : 0,
      playing,
    };
    emit();
  }

  function timestampForStep(step: number): number {
    const clampedStep = Math.min(
      Math.max(step, 0),
      playbackState.totalSteps,
    );
    return clampedStep === 0
      ? 0
      : (moveEndTimestamps[clampedStep - 1] ?? durationMs);
  }

  function animateToStep(step: number): void {
    if (!playbackState.ready) {
      return;
    }
    player.pause();
    autoPlaying = false;
    cancelStepAnimation();
    const fromTimestamp = playbackState.progress * durationMs;
    const targetTimestamp = timestampForStep(step);
    const distance = Math.abs(targetTimestamp - fromTimestamp);
    if (distance <= 0.5) {
      applyTimestamp(targetTimestamp);
      return;
    }
    const animationDurationMs = Math.min(
      Math.max(distance * 0.45, STEP_ANIMATION_MIN_MS),
      STEP_ANIMATION_MAX_MS,
    );
    const startedAt = performance.now();

    const animateFrame = (now: number): void => {
      const linearProgress = Math.min(
        Math.max((now - startedAt) / animationDurationMs, 0),
        1,
      );
      const easedProgress =
        linearProgress < 0.5
          ? 2 * linearProgress * linearProgress
          : 1 -
            Math.pow(-2 * linearProgress + 2, 2) / 2;
      const finished = linearProgress >= 1;
      if (finished) {
        stepAnimationFrameId = null;
      }
      applyTimestamp(
        fromTimestamp +
          (targetTimestamp - fromTimestamp) * easedProgress,
        !finished,
      );
      if (!finished) {
        stepAnimationFrameId =
          requestAnimationFrame(animateFrame);
      }
    };

    playbackState = { ...playbackState, playing: true };
    emit();
    stepAnimationFrameId = requestAnimationFrame(animateFrame);
  }

  async function attachCameraControls(): Promise<void> {
    await player.experimentalCurrentThreeJSPuzzleObject();
    if (destroyed) {
      return;
    }
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    const vantages = await player.experimentalCurrentVantages();
    for (const vantage of vantages) {
      const camera = await vantage.camera();
      if (destroyed) {
        return;
      }
      removeCameraControls = installUnboundedCameraControls(
        player,
        camera as unknown as UnboundedCamera,
        () => vantage.scheduleRender(),
      );
      return;
    }
  }

  player.experimentalModel.detailedTimelineInfo.addFreshListener(
    (timeline) => {
      if (destroyed || !playbackState.ready) {
        return;
      }
      const timestampMs = Number(timeline.timestamp);
      playbackState = {
        ...playbackState,
        currentStep: completedStepsAt(timestampMs),
        progress:
          durationMs > 0
            ? Math.min(Math.max(timestampMs / durationMs, 0), 1)
            : 0,
        playing:
          autoPlaying || stepAnimationFrameId !== null,
      };
      if (timeline.atEnd) {
        autoPlaying = false;
        playbackState.playing = stepAnimationFrameId !== null;
      }
      emit();
    },
  );

  return {
    mount(container) {
      mountedContainer = container;
      container.replaceChildren(player);
      void attachCameraControls();
    },
    show(candidate, play) {
      const version = ++showVersion;
      currentCandidate = candidate;
      applyStickering();
      cancelStepAnimation();
      autoPlaying = false;
      player.pause();
      player.experimentalSetupAlg = candidate.setupAlg;
      player.alg = candidate.solutionAlg;
      player.jumpToStart({ flash: false });
      moveEndTimestamps = [];
      durationMs = 0;
      playbackState = {
        ...INITIAL_PLAYBACK_STATE,
        totalSteps: candidate.solutionAlg
          .trim()
          .split(/\s+/)
          .filter(Boolean).length,
      };
      emit();
      void player.experimentalModel.indexer.get().then((indexer) => {
        if (destroyed || version !== showVersion) {
          return;
        }
        const totalSteps = indexer.numAnimatedLeaves();
        moveEndTimestamps = Array.from(
          { length: totalSteps },
          (_, index) =>
            Number(indexer.indexToMoveStartTimestamp(index)) +
            Number(indexer.moveDuration(index)),
        );
        durationMs = Number(indexer.algDuration());
        playbackState = {
          currentStep: 0,
          totalSteps,
          progress: 0,
          playing: false,
          ready: true,
        };
        emit();
        if (
          play &&
          !globalThis.matchMedia?.(
            "(prefers-reduced-motion: reduce)",
          ).matches
        ) {
          autoPlaying = true;
          playbackState = { ...playbackState, playing: true };
          emit();
          player.play();
        }
      });
    },
    setKeyPiecesOnly(enabled) {
      keyPiecesOnly = enabled;
      applyStickering();
    },
    subscribe(listener) {
      listeners.add(listener);
      listener({ ...playbackState });
      return () => listeners.delete(listener);
    },
    seekToProgress(progress) {
      if (!playbackState.ready) {
        return;
      }
      cancelStepAnimation();
      player.pause();
      autoPlaying = false;
      applyTimestamp(
        Math.min(Math.max(progress, 0), 1) * durationMs,
      );
    },
    previousStep() {
      if (!playbackState.ready) {
        return;
      }
      const timestampMs = playbackState.progress * durationMs;
      const currentBoundary =
        moveEndTimestamps[playbackState.currentStep - 1];
      const atBoundary =
        currentBoundary !== undefined &&
        Math.abs(timestampMs - currentBoundary) <= 0.5;
      animateToStep(
        atBoundary
          ? playbackState.currentStep - 1
          : playbackState.currentStep,
      );
    },
    nextStep() {
      animateToStep(playbackState.currentStep + 1);
    },
    destroy() {
      destroyed = true;
      showVersion += 1;
      cancelStepAnimation();
      removeCameraControls?.();
      removeCameraControls = null;
      player.pause();
      player.remove();
      mountedContainer?.replaceChildren();
      mountedContainer = null;
      listeners.clear();
    },
  };
}
