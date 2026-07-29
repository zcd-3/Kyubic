import { describe, expect, it } from "vitest";
import { MoyuAiV10Clock } from "./moyuAiV10Clock";

describe("MoyuAiV10Clock", () => {
  it("keeps batched device times distinct and monotonic", () => {
    const clock = new MoyuAiV10Clock();
    const first = clock.fitBatch([100, 250, 300], 1000);
    expect(first.map((item) => item.sourceTimestampMs)).toEqual([
      100, 350, 650,
    ]);
    expect(first.map((item) => item.effectiveAt)).toEqual([
      450, 700, 1000,
    ]);

    const second = clock.fitBatch([80, 120], 1210);
    expect(second[0].sourceTimestampMs).toBe(730);
    expect(second[1].sourceTimestampMs).toBe(850);
    expect(second[1].effectiveAt).toBeGreaterThan(second[0].effectiveAt);
    expect(second[0].effectiveAt).toBeGreaterThan(first[2].effectiveAt);
  });

  it("resets all fitting state between connections", () => {
    const clock = new MoyuAiV10Clock();
    clock.fitBatch([500], 1000);
    clock.reset();
    expect(clock.fitBatch([100], 300)).toEqual([
      { sourceTimestampMs: 100, effectiveAt: 300 },
    ]);
  });
});
