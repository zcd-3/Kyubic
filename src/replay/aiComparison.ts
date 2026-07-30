import {
  countHtmMoves,
  orientAlgForCrossColor,
} from "../analysis/cubeSolverOrientationAdapter";
import type {
  AnalysisCandidate,
  AnalysisKind,
  AnalysisSlotId,
} from "../analysis/analysisTypes";
import type { DeepSeekComparisonInput } from "../ai/deepSeekTypes";
import type { CfopSolveRecord } from "../types/records";

export function selectAiComparisonKind(
  record: Pick<CfopSolveRecord, "steps">,
): AnalysisKind {
  const f2lOne = record.steps.find((step) => step.id === "f2l-1");
  return f2lOne?.skipped ? "xcross" : "cross";
}

export interface AiComparisonPlan {
  input: DeepSeekComparisonInput;
  playerCandidate: AnalysisCandidate;
  recommendedCandidate: AnalysisCandidate;
}

const SLOT_IDS = new Set<AnalysisSlotId>([
  "front-left",
  "front-right",
  "back-left",
  "back-right",
]);

function isAnalysisSlotId(value: string | undefined): value is AnalysisSlotId {
  return value !== undefined && SLOT_IDS.has(value as AnalysisSlotId);
}

function chooseRecommendedCandidate(
  record: Pick<CfopSolveRecord, "detectedCfopCrossColor" | "steps">,
  kind: AnalysisKind,
  candidates: readonly AnalysisCandidate[],
): AnalysisCandidate {
  const sameColor = candidates.filter(
    (candidate) =>
      candidate.kind === kind &&
      candidate.crossColor === record.detectedCfopCrossColor,
  );
  if (sameColor.length === 0) {
    throw new Error("没有找到玩家底色对应的推荐解");
  }
  if (kind === "xcross") {
    const slotId = record.steps.find(
      (step) => step.id === "f2l-1",
    )?.slotId;
    if (!isAnalysisSlotId(slotId)) {
      throw new Error("记录中没有可用于定位 XCross 的 F2L 槽位");
    }
    const sameSlot = sameColor.filter(
      (candidate) => candidate.slotId === slotId,
    );
    if (sameSlot.length === 0) {
      throw new Error("没有找到完成玩家 XCross 槽位的推荐解");
    }
    return [...sameSlot].sort(
      (left, right) => left.moveCount - right.moveCount,
    )[0];
  }
  return [...sameColor].sort(
    (left, right) => left.moveCount - right.moveCount,
  )[0];
}

export function createAiComparisonPlan(
  record: Pick<
    CfopSolveRecord,
    "detectedCfopCrossColor" | "moves" | "scramble" | "steps"
  >,
  kind: AnalysisKind,
  candidates: readonly AnalysisCandidate[],
): AiComparisonPlan {
  const crossStep = record.steps.find((step) => step.id === "cross");
  if (!crossStep || crossStep.endMoveIndex < 0) {
    throw new Error("记录中没有可用于比对的 Cross 序列");
  }
  const recommendedCandidate = chooseRecommendedCandidate(
    record,
    kind,
    candidates,
  );
  const playerSlotId =
    kind === "xcross"
      ? record.steps.find((step) => step.id === "f2l-1")?.slotId
      : undefined;
  if (kind === "xcross" && !isAnalysisSlotId(playerSlotId)) {
    throw new Error("记录中没有可用于定位 XCross 的 F2L 槽位");
  }
  const playerSequence = orientAlgForCrossColor(
    record.moves
      .slice(0, crossStep.endMoveIndex + 1)
      .map((item) => item.move)
      .join(" "),
    record.detectedCfopCrossColor,
  );
  const playerCandidate: AnalysisCandidate = {
    id: `ai-player-${kind}-${record.detectedCfopCrossColor}`,
    kind,
    crossColor: record.detectedCfopCrossColor,
    slotId: isAnalysisSlotId(playerSlotId)
      ? playerSlotId
      : undefined,
    setupAlg: recommendedCandidate.setupAlg,
    solutionAlg: playerSequence,
    moveCount: countHtmMoves(playerSequence),
  };
  const bestByOtherColor = new Map<
    string,
    AnalysisCandidate
  >();
  for (const candidate of candidates) {
    if (
      candidate.kind !== kind ||
      candidate.crossColor === record.detectedCfopCrossColor
    ) {
      continue;
    }
    const current = bestByOtherColor.get(candidate.crossColor);
    if (!current || candidate.moveCount < current.moveCount) {
      bestByOtherColor.set(candidate.crossColor, candidate);
    }
  }
  return {
    playerCandidate,
    recommendedCandidate,
    input: {
      kind,
      crossColor: record.detectedCfopCrossColor,
      slotId: isAnalysisSlotId(playerSlotId)
        ? playerSlotId
        : undefined,
      playerSequence,
      playerMoveCount: playerCandidate.moveCount,
      recommendedSequence: recommendedCandidate.solutionAlg,
      recommendedMoveCount: recommendedCandidate.moveCount,
      otherColorMinimums: [...bestByOtherColor.values()].map(
        (candidate) => ({
          color: candidate.crossColor,
          moveCount: candidate.moveCount,
          sequence: candidate.solutionAlg,
        }),
      ),
    },
  };
}
