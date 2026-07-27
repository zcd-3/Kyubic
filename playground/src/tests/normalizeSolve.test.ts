import { describe, expect, it, vi } from "vitest";
import { normalizeExtendedSolve } from "../domain/normalizeSolve";

const baseSolve = {
  id: "solve-id",
  analysis: {
    steps: [
      {
        time: 1000,
        skipped: false,
        has_turns: true,
        execution_time: 700,
        recognition_time: 300,
        cumulative_time: 1000,
        recorded_moves: "R[1000]",
        turns_per_second: 1,
      },
    ],
    solving_time: 1000,
    recorded_moves: "R[100] U2'[1000]",
    turns_per_second: 2,
    total_execution_time: 700,
    total_recognition_time: 300,
  },
  inspection_time: 5819,
  scramble: {
    scramble: "U F R",
  },
  solution: "F[1000]",
  time: 1000,
  timer_time: 1000,
  turns_per_second: 1,
};

describe("normalizeExtendedSolve", () => {
  it("uses analysis.recorded_moves and maps metrics", () => {
    const result = normalizeExtendedSolve(baseSolve);

    expect(result.id).toBe("solve-id");
    expect(result.scramble).toBe("U F R");
    expect(result.moveAlg).toBe("R U2'");
    expect(result.moves).toHaveLength(2);
    expect(result.metrics).toEqual({
      solvingTimeMs: 1000,
      totalRecognitionTimeMs: 300,
      totalExecutionTimeMs: 700,
      inspectionTimeMs: 5819,
      turnsPerSecond: 2,
    });
  });

  it("falls back to solution and top-level timing data", () => {
    const result = normalizeExtendedSolve({
      ...baseSolve,
      analysis: {
        ...baseSolve.analysis,
        recorded_moves: "",
        solving_time: undefined,
        turns_per_second: undefined,
      },
      solution: "F[750]",
      time: 750,
      turns_per_second: 1.5,
    });

    expect(result.moveAlg).toBe("F");
    expect(result.metrics.solvingTimeMs).toBe(750);
    expect(result.metrics.turnsPerSecond).toBe(1.5);
  });

  it("warns but remains playable when total time differs", () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = normalizeExtendedSolve({
      ...baseSolve,
      analysis: {
        ...baseSolve.analysis,
        solving_time: 2000,
      },
    });

    expect(result.moves.at(-1)?.timestampMs).toBe(1000);
    expect(result.metrics.solvingTimeMs).toBe(2000);
    expect(warning).toHaveBeenCalledOnce();
    warning.mockRestore();
  });

  it("rejects missing required replay data", () => {
    expect(() =>
      normalizeExtendedSolve({ ...baseSolve, analysis: undefined }),
    ).toThrow("复原数据缺少 analysis");
    expect(() =>
      normalizeExtendedSolve({ ...baseSolve, scramble: {} }),
    ).toThrow("复原数据缺少打乱公式");
  });
});
