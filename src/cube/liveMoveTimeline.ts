import { TURN_ANIMATION_DURATION_MS } from "../timing/animationTiming";
import { normalizeMove } from "./moveNormalizer";
import { isCubeRotation } from "./cubeRotation";
import { isWideTurn } from "./wideTurn";

const EPSILON = 0.000_001;

export function cubingDurationForMove(move: string): number {
  const double = isCubeRotation(move) || isWideTurn(move)
    ? move.endsWith("2")
    : normalizeMove(move).amount === 2;
  return double ? 1500 : 1000;
}

export function expandMoveForAnimation(move: string): string[] {
  if (isCubeRotation(move) || isWideTurn(move)) {
    return move.endsWith("2") ? [move[0], move[0]] : [move];
  }
  const normalized = normalizeMove(move);
  if (normalized.amount !== 2) {
    return [normalized.notation];
  }
  return [normalized.family, normalized.family];
}

export function moveProgressToCubingTimestamp(
  progress: number,
  moveDurations: number[],
): number {
  const completedMoveCount = Math.min(
    Math.floor(progress),
    moveDurations.length,
  );
  let timestampMs = moveDurations
    .slice(0, completedMoveCount)
    .reduce((total, duration) => total + duration, 0);

  if (completedMoveCount < moveDurations.length) {
    timestampMs +=
      (progress - completedMoveCount) *
      moveDurations[completedMoveCount];
  }
  return timestampMs;
}

export class LiveMoveTimeline {
  private progress = 0;
  private target = 0;
  private lastTimestampMs: number | null = null;
  private turnDurationsMs: number[] = [];

  public appendMove(
    nowMs: number,
    durationMs = TURN_ANIMATION_DURATION_MS,
  ): void {
    if (!this.hasPending()) {
      this.lastTimestampMs = nowMs;
    }
    this.turnDurationsMs.push(Math.max(durationMs, 1));
    this.target += 1;
  }

  public advance(nowMs: number): number {
    if (this.lastTimestampMs === null) {
      this.lastTimestampMs = nowMs;
      return this.progress;
    }

    let elapsedMs = Math.max(nowMs - this.lastTimestampMs, 0);
    this.lastTimestampMs = nowMs;

    while (elapsedMs > 0 && this.progress < this.target) {
      const moveIndex = Math.floor(this.progress);
      const fraction = this.progress - moveIndex;
      const durationMs =
        this.turnDurationsMs[moveIndex] ??
        TURN_ANIMATION_DURATION_MS;
      const remainingMs = (1 - fraction) * durationMs;
      if (elapsedMs >= remainingMs) {
        this.progress = moveIndex + 1;
        elapsedMs -= remainingMs;
      } else {
        this.progress += elapsedMs / durationMs;
        elapsedMs = 0;
      }
    }
    return this.progress;
  }

  public getProgress(): number {
    return this.progress;
  }

  public hasPending(): boolean {
    return this.target - this.progress > EPSILON;
  }

  public getPendingDurationMs(): number {
    if (!this.hasPending()) {
      return 0;
    }
    const moveIndex = Math.floor(this.progress);
    const fraction = this.progress - moveIndex;
    const currentDurationMs =
      this.turnDurationsMs[moveIndex] ??
      TURN_ANIMATION_DURATION_MS;
    return (
      (1 - fraction) * currentDurationMs +
      this.turnDurationsMs
        .slice(moveIndex + 1)
        .reduce((total, durationMs) => total + durationMs, 0)
    );
  }

  public limitPendingDuration(maxDurationMs: number): void {
    let excessMs =
      this.getPendingDurationMs() - Math.max(maxDurationMs, 0);
    while (excessMs > 0 && this.progress < this.target) {
      const moveIndex = Math.floor(this.progress);
      const fraction = this.progress - moveIndex;
      const durationMs =
        this.turnDurationsMs[moveIndex] ??
        TURN_ANIMATION_DURATION_MS;
      const remainingMs = (1 - fraction) * durationMs;
      if (excessMs >= remainingMs) {
        this.progress = moveIndex + 1;
        excessMs -= remainingMs;
      } else {
        this.progress += excessMs / durationMs;
        excessMs = 0;
      }
    }
  }

  public reset(): void {
    this.progress = 0;
    this.target = 0;
    this.lastTimestampMs = null;
    this.turnDurationsMs = [];
  }
}
