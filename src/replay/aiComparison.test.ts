import { describe, expect, it } from "vitest";
import type { AnalysisCandidate } from "../analysis/analysisTypes";
import type { TimedMove } from "../types/moves";
import type { SolveStep } from "../types/records";
import {
  createAiComparisonPlan,
  selectAiComparisonKind,
} from "./aiComparison";

function f2lOne(skipped: boolean): SolveStep {
  return {
    id: "f2l-1",
    label: "F2L 1",
    startMoveIndex: 0,
    endMoveIndex: skipped ? -1 : 0,
    startMs: 0,
    endMs: 0,
    durationMs: 0,
    inspectMs: 0,
    executeMs: 0,
    moveCount: skipped ? 0 : 1,
    skipped,
  };
}

describe("AI comparison selection", () => {
  it("uses XCross when F2L 1 was skipped", () => {
    expect(
      selectAiComparisonKind({ steps: [f2lOne(true)] }),
    ).toBe("xcross");
  });

  it("uses Cross when F2L 1 was not skipped", () => {
    expect(
      selectAiComparisonKind({ steps: [f2lOne(false)] }),
    ).toBe("cross");
  });
});

function candidate(
  id: string,
  overrides: Partial<AnalysisCandidate> = {},
): AnalysisCandidate {
  return {
    id,
    kind: "cross",
    crossColor: "white",
    setupAlg: "x2 R U",
    solutionAlg: "R' U'",
    moveCount: 2,
    ...overrides,
  };
}

const moves: TimedMove[] = [
  { index: 0, move: "U", tMs: 100 },
  { index: 1, move: "F'", tMs: 200 },
  { index: 2, move: "R", tMs: 300 },
];

describe("AI comparison plan", () => {
  it("converts a white-bottom player Cross and includes other-color minima", () => {
    const plan = createAiComparisonPlan(
      {
        detectedCfopCrossColor: "white",
        scramble: "R U",
        moves,
        steps: [
          {
            ...f2lOne(false),
            id: "cross",
            label: "Cross",
            endMoveIndex: 1,
            moveCount: 2,
          },
          f2lOne(false),
        ],
      },
      "cross",
      [
        candidate("white"),
        candidate("yellow-long", {
          crossColor: "yellow",
          moveCount: 5,
        }),
        candidate("yellow-short", {
          crossColor: "yellow",
          solutionAlg: "D",
          moveCount: 1,
        }),
      ],
    );

    expect(plan.input.playerSequence).toBe("D B'");
    expect(plan.recommendedCandidate.id).toBe("white");
    expect(plan.input.otherColorMinimums).toEqual([
      { color: "yellow", moveCount: 1, sequence: "D" },
    ]);
  });

  it("selects the XCross candidate for the skipped F2L 1 slot", () => {
    const skipped = {
      ...f2lOne(true),
      slotId: "back-right",
    };
    const plan = createAiComparisonPlan(
      {
        detectedCfopCrossColor: "yellow",
        scramble: "R U",
        moves,
        steps: [
          {
            ...f2lOne(false),
            id: "cross",
            label: "Cross",
            endMoveIndex: 1,
            moveCount: 2,
          },
          skipped,
        ],
      },
      "xcross",
      [
        candidate("front", {
          kind: "xcross",
          crossColor: "yellow",
          slotId: "front-left",
        }),
        candidate("back", {
          kind: "xcross",
          crossColor: "yellow",
          slotId: "back-right",
          moveCount: 4,
        }),
      ],
    );

    expect(plan.recommendedCandidate.id).toBe("back");
    expect(plan.playerCandidate.slotId).toBe("back-right");
    expect(plan.input.playerSequence).toBe("U F'");
  });

  it("does not substitute a recommendation for another XCross slot", () => {
    expect(() =>
      createAiComparisonPlan(
        {
          detectedCfopCrossColor: "yellow",
          scramble: "R U",
          moves,
          steps: [
            {
              ...f2lOne(false),
              id: "cross",
              label: "Cross",
              endMoveIndex: 1,
              moveCount: 2,
            },
            {
              ...f2lOne(true),
              slotId: "back-right",
            },
          ],
        },
        "xcross",
        [
          candidate("wrong-slot", {
            kind: "xcross",
            crossColor: "yellow",
            slotId: "front-left",
          }),
        ],
      ),
    ).toThrow("没有找到完成玩家 XCross 槽位的推荐解");
  });
});
