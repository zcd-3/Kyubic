import type {
  CfopAnalysisResult,
  CfopCandidateAnalysis,
  CfopMilestone,
} from "./cfopTypes";

function milestoneTime(
  candidate: CfopCandidateAnalysis,
  stepId: CfopMilestone["stepId"],
): number {
  return (
    candidate.milestones.find((item) => item.stepId === stepId)
      ?.completedAtMs ?? Number.POSITIVE_INFINITY
  );
}

function nonZeroStageCount(candidate: CfopCandidateAnalysis): number {
  let previousTime = 0;
  let count = 0;
  for (const milestone of candidate.milestones) {
    if (milestone.completedAtMs > previousTime) {
      count += 1;
    }
    previousTime = milestone.completedAtMs;
  }
  return count;
}

export function detectCfopFrame(
  candidates: readonly CfopCandidateAnalysis[],
): CfopAnalysisResult {
  if (candidates.length === 0) {
    throw new Error("缺少 CFOP 底色候选");
  }

  const scored = [...candidates].sort((left, right) => {
    for (const stepId of ["f2l-4", "f2l-1", "cross"] as const) {
      const difference =
        milestoneTime(left, stepId) - milestoneTime(right, stepId);
      if (difference !== 0) {
        return difference;
      }
    }
    const countDifference =
      nonZeroStageCount(right) - nonZeroStageCount(left);
    if (countDifference !== 0) {
      return countDifference;
    }
    return left.color === "white" ? -1 : 1;
  });

  const winner = scored[0];
  const runnerUp = scored[1];
  const ambiguous =
    runnerUp !== undefined &&
    milestoneTime(winner, "f2l-4") ===
      milestoneTime(runnerUp, "f2l-4") &&
    milestoneTime(winner, "f2l-1") ===
      milestoneTime(runnerUp, "f2l-1") &&
    milestoneTime(winner, "cross") ===
      milestoneTime(runnerUp, "cross") &&
    nonZeroStageCount(winner) === nonZeroStageCount(runnerUp);

  return {
    ...winner,
    diagnostics: ambiguous ? ["ambiguous-cross-color"] : [],
  };
}

