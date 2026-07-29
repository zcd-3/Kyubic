import { describe, expect, it } from "vitest";
import {
  WHITE_CROSS_FRAME,
  YELLOW_CROSS_FRAME,
} from "./cfopFrame";
import { CFOP_STEP_ORDER } from "./cfopProgressTracker";
import { detectCfopFrame } from "./detectCfopFrame";
import type { CfopCandidateAnalysis } from "./cfopTypes";

function candidate(
  color: "white" | "yellow",
  times: readonly number[],
): CfopCandidateAnalysis {
  return {
    color,
    frame:
      color === "white" ? WHITE_CROSS_FRAME : YELLOW_CROSS_FRAME,
    milestones: CFOP_STEP_ORDER.map((stepId, index) => ({
      stepId,
      completedAtMoveIndex: index,
      completedAtMs: times[index],
      solvedSlotIds: [],
      completionSource: "move",
    })),
  };
}

describe("detectCfopFrame", () => {
  it("selects yellow when its F2L candidate completes first", () => {
    const result = detectCfopFrame([
      candidate("white", [300, 500, 800, 1100, 1500, 1800, 2100]),
      candidate("yellow", [400, 600, 750, 900, 1200, 1700, 2100]),
    ]);
    expect(result.color).toBe("yellow");
    expect(result.diagnostics).toEqual([]);
  });

  it("uses white only for a fully ambiguous deterministic fallback", () => {
    const times = [300, 500, 800, 1100, 1500, 1800, 2100];
    const result = detectCfopFrame([
      candidate("yellow", times),
      candidate("white", times),
    ]);
    expect(result.color).toBe("white");
    expect(result.diagnostics).toContain("ambiguous-cross-color");
  });
});
