import type { KPatternData, KPatternOrbitData } from "cubing/kpuzzle";
import type { CubeState } from "../cube/cubeTypes";
import { allFixedOrientations } from "../orientation/fixedOrientation";
import type { TimedMove } from "../types/moves";
import type { SolveMilestone } from "../types/records";
import {
  ROUX_STEP_ORDER,
  type RouxAnalysisResult,
  type RouxColors,
  type RouxStepId,
} from "./rouxTypes";

// cubing.js Reid positions for L/D and R/D blocks and the U corners.
const LEFT_BLOCK = { center: 1, edges: [7, 9, 11], corners: [5, 6] };
const RIGHT_BLOCK = { center: 3, edges: [5, 8, 10], corners: [4, 7] };
const UPPER_CORNERS = [0, 1, 2, 3];
const ORIENTATIONS = allFixedOrientations();

interface Candidate {
  colors: Required<RouxColors>;
  target: KPatternData;
  upperCornerStates: readonly KPatternOrbitData[];
  milestones: SolveMilestone<RouxStepId>[];
}

function matchesPieces(
  actual: KPatternOrbitData,
  target: KPatternOrbitData,
  positions: readonly number[],
): boolean {
  return positions.every((position) =>
    actual.pieces[position] === target.pieces[position] &&
    actual.orientation[position] === target.orientation[position],
  );
}

function matchesBlock(
  actual: KPatternData,
  target: KPatternData,
  block: typeof LEFT_BLOCK,
): boolean {
  // The M-slice centers can move without breaking either block.
  return actual.CENTERS.pieces[block.center] === target.CENTERS.pieces[block.center] &&
    matchesPieces(actual.EDGES, target.EDGES, block.edges) &&
    matchesPieces(actual.CORNERS, target.CORNERS, block.corners);
}

function completedSteps(actual: KPatternData, candidate: Candidate): number {
  if (!matchesBlock(actual, candidate.target, LEFT_BLOCK)) return 0;
  if (!matchesBlock(actual, candidate.target, RIGHT_BLOCK)) return 1;
  return candidate.upperCornerStates.some((corners) =>
    matchesPieces(actual.CORNERS, corners, UPPER_CORNERS),
  ) ? 3 : 2;
}

function captureMilestones(
  candidate: Candidate,
  completed: number,
  move?: TimedMove,
): void {
  while (candidate.milestones.length < completed) {
    candidate.milestones.push({
      stepId: ROUX_STEP_ORDER[candidate.milestones.length],
      completedAtMoveIndex: move?.index ?? -1,
      completedAtMs: move?.tMs ?? 0,
      completionSource: move ? "move" : "initial-state",
    });
  }
}

function compareCandidates(left: Candidate, right: Candidate): number {
  // A finished CMLL or pair of blocks is stronger evidence than a lone block.
  for (const stepId of ["cmll", "second-block", "first-block"] as const) {
    const leftIndex = left.milestones.find((step) => step.stepId === stepId)
      ?.completedAtMoveIndex ?? Infinity;
    const rightIndex = right.milestones.find((step) => step.stepId === stepId)
      ?.completedAtMoveIndex ?? Infinity;
    if (leftIndex !== rightIndex) return leftIndex - rightIndex;
  }
  return 0;
}

export function analyzeRouxProgress(
  initialState: CubeState,
  moves: readonly TimedMove[],
): RouxAnalysisResult {
  const { kpuzzle } = initialState;
  const solved = kpuzzle.defaultPattern();
  const rotations = ORIENTATIONS.map(({ rotationAlg }) => kpuzzle.algToTransformation(rotationAlg));
  const candidates = ORIENTATIONS.map<Candidate>(({ logicalFaceColors }, index) => {
    const target = solved.applyTransformation(rotations[index]);
    return {
      colors: { bottom: logicalFaceColors.D, firstBlockSide: logicalFaceColors.L },
      target: target.patternData,
      upperCornerStates: [
        target,
        target.applyMove("U"),
        target.applyMove("U2"),
        target.applyMove("U'"),
      ].map((state) => state.patternData.CORNERS),
      milestones: [],
    };
  });

  function capture(state: CubeState, move?: TimedMove): void {
    if (state.experimentalIsSolved({
      ignorePuzzleOrientation: true,
      ignoreCenterOrientation: true,
    })) {
      for (const candidate of candidates) {
        captureMilestones(candidate, ROUX_STEP_ORDER.length, move);
      }
      return;
    }

    for (const rotation of rotations) {
      const oriented = state.applyTransformation(rotation).patternData;
      for (const candidate of candidates) {
        if (candidate.milestones.length < 3) {
          captureMilestones(candidate, completedSteps(oriented, candidate), move);
        }
      }
    }
  }

  let state = initialState;
  capture(state);
  for (const move of moves) {
    state = state.applyMove(move.move);
    capture(state, move);
  }

  candidates.sort(compareCandidates);
  const best = candidates[0];
  const tied = candidates.filter((candidate) => compareCandidates(best, candidate) === 0);
  const { bottom, firstBlockSide } = best.colors;
  return {
    milestones: best.milestones,
    colors: tied.every((candidate) => candidate.colors.bottom === bottom)
      ? { bottom, ...(tied.length === 1 ? { firstBlockSide } : {}) }
      : undefined,
  };
}
