export interface MoyuMoveTiming {
  sourceTimestampMs: number;
  effectiveAt: number;
}

/**
 * Builds a monotonic device timeline from the V10's per-move intervals,
 * then fits that timeline to performance.now() at notification receipt.
 */
export class MoyuAiV10Clock {
  private deviceTimestampMs = 0;
  private hostOffsetMs: number | null = null;
  private lastEffectiveAt = Number.NEGATIVE_INFINITY;

  reset(): void {
    this.deviceTimestampMs = 0;
    this.hostOffsetMs = null;
    this.lastEffectiveAt = Number.NEGATIVE_INFINITY;
  }

  fitBatch(
    intervalsMs: readonly number[],
    receivedAt: number,
  ): MoyuMoveTiming[] {
    const sourceTimes = intervalsMs.map((interval) => {
      this.deviceTimestampMs += Math.max(interval, 0);
      return this.deviceTimestampMs;
    });
    const latestSource =
      sourceTimes.at(-1) ?? this.deviceTimestampMs;
    const observedOffset = receivedAt - latestSource;
    this.hostOffsetMs =
      this.hostOffsetMs === null
        ? observedOffset
        : this.hostOffsetMs * 0.9 + observedOffset * 0.1;

    return sourceTimes.map((sourceTimestampMs) => {
      const fitted = sourceTimestampMs + (this.hostOffsetMs ?? 0);
      const effectiveAt = Math.max(fitted, this.lastEffectiveAt + 0.01);
      this.lastEffectiveAt = effectiveAt;
      return { sourceTimestampMs, effectiveAt };
    });
  }
}
