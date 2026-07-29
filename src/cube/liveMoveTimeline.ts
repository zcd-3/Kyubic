import { TURN_ANIMATION_DURATION_MS } from "../timing/animationTiming";
import { normalizeMove } from "./moveNormalizer";

const EPSILON = 0.000_001;

export function cubingDurationForMove(move: string): number {
  return normalizeMove(move).amount === 2 ? 1500 : 1000;
}

export function expandMoveForAnimation(move: string): string[] {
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

  public appendMove(nowMs: number): void {
    if (!this.hasPending()) {
      this.lastTimestampMs = nowMs;
    }
    this.target += 1;
  }

  public advance(nowMs: number): number {
    if (this.lastTimestampMs === null) {
      this.lastTimestampMs = nowMs;
      return this.progress;
    }

    const elapsedMs = Math.max(nowMs - this.lastTimestampMs, 0);
    this.lastTimestampMs = nowMs;
    this.progress = Math.min(
      this.progress + elapsedMs / TURN_ANIMATION_DURATION_MS,
      this.target,
    );
    return this.progress;
  }

  public getProgress(): number {
    return this.progress;
  }

  public hasPending(): boolean {
    return this.target - this.progress > EPSILON;
  }

  public getPendingDurationMs(): number {
    return (
      Math.max(this.target - this.progress, 0) *
      TURN_ANIMATION_DURATION_MS
    );
  }

  public reset(): void {
    this.progress = 0;
    this.target = 0;
    this.lastTimestampMs = null;
  }
}
