import type { CubeState } from "../cube/cubeTypes";
import { calculateCorrection } from "../scramble/correctionCalculator";
import type { TimedMove } from "../types/moves";
import type { SolveOutcome } from "../types/records";
import {
  detectBldTransitionCode,
  encodeBldState,
} from "./bldEncoder";
import {
  createBldCodeUnit,
  createBldCodeUnitsFromSolveCode,
} from "./bldCodeUnits";
import type {
  BldCodeUnit,
  BldDetectedStep,
  BldDetectedStepKind,
  BldProgressAnalysisResult,
} from "./bldProgressTypes";
import type { BldSettingsV2 } from "./bldTypes";

interface OrbitPatternData {
  pieces: readonly number[];
  orientation: readonly number[];
}

interface CenterPatternData {
  pieces: readonly number[];
}

interface OrientationNormalizedState {
  state: CubeState;
  correctionMoves: string[];
}

interface CandidateUnit {
  kind: Exclude<BldDetectedStepKind, "bld-error">;
  edgeTargets: string[];
  cornerTargets: string[];
}

function candidateFromCodeUnit(unit: BldCodeUnit): CandidateUnit {
  return {
    kind:
      unit.kind === "edge-cycle"
        ? "bld-edge-cycle"
        : unit.kind === "corner-cycle"
          ? "bld-corner-cycle"
          : "bld-parity",
    edgeTargets: [...unit.edgeTargets],
    cornerTargets: [...unit.cornerTargets],
  };
}

function hasSameCandidate(
  left: CandidateUnit,
  right: CandidateUnit,
): boolean {
  return (
    left.kind === right.kind &&
    left.edgeTargets.join("") === right.edgeTargets.join("") &&
    left.cornerTargets.join("") === right.cornerTargets.join("")
  );
}

function firstCandidateTarget(candidate: CandidateUnit): string | undefined {
  return candidate.edgeTargets[0] ?? candidate.cornerTargets[0];
}

export const BLD_COMPLETED_UNRECOGNIZED_TAIL =
  "bld-completed-unrecognized-tail";
export const BLD_INFERRED_CODE_FAILED =
  "bld-inferred-code-failed";

const CUBE_ORIENTATION_ALGS = ["", "x", "x2", "x'", "z", "z'"]
  .flatMap((base) =>
    ["", "y", "y2", "y'"].map((spin) =>
      [base, spin].filter(Boolean).join(" "),
    ),
  );

function orbitData(
  state: CubeState,
  orbit: "EDGES" | "CORNERS",
): OrbitPatternData {
  return state.patternData[orbit] as OrbitPatternData;
}

function changedCubieCount(data: OrbitPatternData): number {
  return data.pieces.reduce(
    (count, piece, position) =>
      count +
      Number(piece !== position || data.orientation[position] !== 0),
    0,
  );
}

function changedCubies(state: CubeState): number {
  return (
    changedCubieCount(orbitData(state, "EDGES")) +
    changedCubieCount(orbitData(state, "CORNERS"))
  );
}

function hasSameCubies(left: CubeState, right: CubeState): boolean {
  return (["EDGES", "CORNERS"] as const).every((orbit) => {
    const leftData = orbitData(left, orbit);
    const rightData = orbitData(right, orbit);
    return (
      leftData.pieces.every(
        (piece, position) => piece === rightData.pieces[position],
      ) &&
      leftData.orientation.every(
        (value, position) => value === rightData.orientation[position],
      )
    );
  });
}

function normalizeCubeOrientation(
  state: CubeState,
): OrientationNormalizedState {
  for (const alg of CUBE_ORIENTATION_ALGS) {
    const candidate = alg ? state.applyAlg(alg) : state;
    const centers = candidate.patternData.CENTERS as CenterPatternData;
    if (centers.pieces.every((piece, position) => piece === position)) {
      return {
        state: candidate,
        correctionMoves: alg ? alg.split(" ") : [],
      };
    }
  }
  return { state, correctionMoves: [] };
}

function invertMoves(moves: readonly string[]): string[] {
  return [...moves].reverse().map((move) => {
    if (move.endsWith("2") || move.endsWith("2'")) {
      return `${move[0]}2`;
    }
    return move.endsWith("'") ? move.slice(0, -1) : `${move}'`;
  });
}

function detectCandidateUnit(
  solvedState: CubeState,
  segmentDelta: CubeState,
  segmentMoves: readonly string[],
  orientationCorrectionMoves: readonly string[],
  settings: BldSettingsV2,
): CandidateUnit | null {
  const changedEdges = changedCubieCount(
    orbitData(segmentDelta, "EDGES"),
  );
  const changedCorners = changedCubieCount(
    orbitData(segmentDelta, "CORNERS"),
  );
  const possibleEdge =
    changedEdges > 0 && changedEdges <= 3 && changedCorners === 0;
  const possibleCorner =
    changedCorners > 0 && changedCorners <= 3 && changedEdges === 0;
  const possibleParity =
    changedEdges > 0 &&
    changedCorners > 0 &&
    changedEdges + changedCorners === 4;

  if (!possibleEdge && !possibleCorner && !possibleParity) {
    return null;
  }

  const inverseMoves = [
    ...invertMoves(orientationCorrectionMoves),
    ...calculateCorrection([...segmentMoves]),
  ];
  const inverseDelta = solvedState.applyAlg(inverseMoves.join(" "));
  const code = encodeBldState(inverseDelta, settings);
  const directDoubleEdgeFlip =
    possibleEdge &&
    code.edges.length === 4 &&
    orbitData(inverseDelta, "EDGES").pieces.every(
      (piece, position) => piece === position,
    );
  const directMultiCornerTwist =
    possibleCorner &&
    (code.corners.length === 4 || code.corners.length === 6) &&
    orbitData(inverseDelta, "CORNERS").pieces.every(
      (piece, position) => piece === position,
    );

  if (
    possibleEdge &&
    (code.edges.length === 2 || directDoubleEdgeFlip) &&
    code.corners.length === 0
  ) {
    return {
      kind: "bld-edge-cycle",
      edgeTargets: [...code.edges],
      cornerTargets: [],
    };
  }
  if (
    possibleCorner &&
    (code.corners.length === 2 || directMultiCornerTwist) &&
    code.edges.length === 0
  ) {
    return {
      kind: "bld-corner-cycle",
      edgeTargets: [],
      cornerTargets: [...code.corners],
    };
  }
  if (
    possibleParity &&
    code.edges.length > 0 &&
    code.corners.length > 0 &&
    code.edges.length % 2 === 1 &&
    code.corners.length % 2 === 1
  ) {
    return {
      kind: "bld-parity",
      edgeTargets: [...code.edges],
      cornerTargets: [...code.corners],
    };
  }
  return null;
}

function hasSameOrientationCorrection(
  left: readonly string[],
  right: readonly string[],
): boolean {
  return left.join(" ") === right.join(" ");
}

function codeUnitKind(
  kind: CandidateUnit["kind"],
): "edge-cycle" | "corner-cycle" | "parity" {
  switch (kind) {
    case "bld-edge-cycle":
      return "edge-cycle";
    case "bld-corner-cycle":
      return "corner-cycle";
    case "bld-parity":
      return "parity";
  }
}

function candidateFromStateTransition(
  before: CubeState,
  after: CubeState,
  settings: BldSettingsV2,
): CandidateUnit | null {
  const transition = detectBldTransitionCode(before, after, settings);
  if (transition?.edgeTargets.length === 2 &&
      transition.cornerTargets.length === 0) {
    return {
      kind: "bld-edge-cycle",
      edgeTargets: transition.edgeTargets,
      cornerTargets: [],
    };
  }
  if (transition?.cornerTargets.length === 2 &&
      transition.edgeTargets.length === 0) {
    return {
      kind: "bld-corner-cycle",
      edgeTargets: [],
      cornerTargets: transition.cornerTargets,
    };
  }
  return null;
}

function stateCodeUnits(
  state: CubeState,
  settings: BldSettingsV2,
): BldCodeUnit[] {
  return createBldCodeUnitsFromSolveCode(
    encodeBldState(normalizeCubeOrientation(state).state, settings),
  ).units;
}

function sameCodeUnit(left: BldCodeUnit, right: BldCodeUnit): boolean {
  // Parity targets are re-encoded as preceding cycles disappear.
  if (left.kind === "parity" && right.kind === "parity") {
    return true;
  }
  return (
    left.kind === right.kind &&
    left.edgeTargets.join("") === right.edgeTargets.join("") &&
    left.cornerTargets.join("") === right.cornerTargets.join("")
  );
}

function candidateFromConsumedStateUnit(
  previous: readonly BldCodeUnit[],
  current: readonly BldCodeUnit[],
): CandidateUnit | null {
  if (
    current.length !== previous.length - 1 ||
    !current.every((unit, index) => sameCodeUnit(unit, previous[index + 1]))
  ) {
    return null;
  }
  return previous[0] ? candidateFromCodeUnit(previous[0]) : null;
}

function canConsumeRemainingUnitsInOrder(
  state: CubeState,
  moves: readonly TimedMove[],
  units: readonly BldCodeUnit[],
  settings: BldSettingsV2,
): boolean {
  let currentState = state;
  let currentUnits = units;
  for (const move of moves) {
    currentState = currentState.applyMove(move.move);
    const nextUnits = stateCodeUnits(currentState, settings);
    if (
      nextUnits.length === currentUnits.length - 1 &&
      nextUnits.every((unit, index) =>
        sameCodeUnit(unit, currentUnits[index + 1]),
      )
    ) {
      currentUnits = nextUnits;
    }
  }
  return currentUnits.length === 0;
}

function matchesRecoveredSuffixStart(
  current: readonly BldCodeUnit[],
  next: BldCodeUnit,
): boolean {
  if (next.kind === "parity") {
    return current.length === 1 && sameCodeUnit(current[0], next);
  }
  const firstSameKind = current.find((unit) => unit.kind === next.kind);
  return firstSameKind !== undefined && sameCodeUnit(firstSameKind, next);
}

function recoverCompletedSuffixBoundaries(
  state: CubeState,
  moves: readonly TimedMove[],
  units: readonly BldCodeUnit[],
  settings: BldSettingsV2,
): number[] | null {
  const states: CubeState[] = [];
  let currentState = state;
  for (const move of moves) {
    currentState = currentState.applyMove(move.move);
    states.push(currentState);
  }

  function search(unitIndex: number, moveOffset: number): number[] | null {
    const nextUnit = units[unitIndex + 1];
    for (let offset = moveOffset; offset < states.length; offset += 1) {
      const isBoundary = nextUnit
        ? matchesRecoveredSuffixStart(
            stateCodeUnits(states[offset], settings),
            nextUnit,
          )
        : changedCubies(normalizeCubeOrientation(states[offset]).state) === 0;
      if (!isBoundary) {
        continue;
      }
      if (unitIndex === units.length - 1) {
        return offset === states.length - 1 ? [offset] : null;
      }
      const rest = search(unitIndex + 1, offset + 1);
      if (rest) {
        return [offset, ...rest];
      }
    }
    return null;
  }

  return units.length > 0 ? search(0, 0) : [];
}

export interface AnalyzeBldProgressInput {
  initialState: CubeState;
  solvedState: CubeState;
  moves: readonly TimedMove[];
  durationMs: number;
  outcome: SolveOutcome;
  settings: BldSettingsV2;
}

export function analyzeBldProgress({
  initialState,
  solvedState,
  moves,
  durationMs,
  outcome,
  settings,
}: AnalyzeBldProgressInput): BldProgressAnalysisResult {
  const detectedSteps: BldDetectedStep[] = [];
  const playerUnits: BldCodeUnit[] = [];
  const diagnostics: string[] = [];
  let actualState = initialState;
  let lastTrustedActualState = initialState;
  let lastTrustedState = initialState;
  let segmentDelta = solvedState;
  let segmentMoves: string[] = [];
  let segmentStartOffset = 0;
  let previousEndMs = 0;
  let trustedThroughMoveIndex = -1;
  let forcedUnrecognizedTail = false;
  let recoveredAfterRejectedCandidate = false;
  // These units are re-encoded from the live cube state after player moves.
  // They are not the recommended code captured when the scramble was shown.
  let trustedStateUnits = stateCodeUnits(initialState, settings);
  let lastTrustedCorrectionMoves = normalizeCubeOrientation(
    initialState,
  ).correctionMoves;
  let trustedChangedCubies = changedCubies(
    normalizeCubeOrientation(initialState).state,
  );

  for (let offset = 0; offset < moves.length; offset += 1) {
    const move = moves[offset];
    actualState = actualState.applyMove(move.move);
    segmentDelta = segmentDelta.applyMove(move.move);
    segmentMoves.push(move.move);
    const normalizedActual = normalizeCubeOrientation(actualState);
    const normalizedActualState = normalizedActual.state;
    const normalizedSegment = normalizeCubeOrientation(segmentDelta);
    const candidate = detectCandidateUnit(
      solvedState,
      normalizedSegment.state,
      segmentMoves,
      normalizedSegment.correctionMoves,
      settings,
    );
    const candidateRemainingUnits = stateCodeUnits(
      actualState,
      settings,
    );
    const candidateChangedCubies = changedCubies(
      normalizedActualState,
    );
    const transitionCandidate = candidateFromStateTransition(
      lastTrustedState,
      normalizedActualState,
      settings,
    );
    const consumedStateCandidate = candidateFromConsumedStateUnit(
      trustedStateUnits,
      candidateRemainingUnits,
    );
    const transitionCandidateIsStrong =
      consumedStateCandidate === null &&
      transitionCandidate !== null &&
      (
        candidateRemainingUnits.length < trustedStateUnits.length ||
        candidateChangedCubies < trustedChangedCubies ||
        (
          candidate !== null &&
          (
            firstCandidateTarget(transitionCandidate) !==
              firstCandidateTarget(candidate) ||
            (
              hasSameCandidate(transitionCandidate, candidate) &&
              (
                hasSameOrientationCorrection(
                  lastTrustedCorrectionMoves,
                  normalizedActual.correctionMoves,
                ) ||
                candidateRemainingUnits.length < trustedStateUnits.length
              )
            )
          )
        )
      );
    // A cycle break may re-encode every remaining label. Only trust a
    // one-unit drop when the rest of this completed solve reaches zero by
    // exact suffix consumption.
    const unitCountCandidate =
      outcome === "completed" &&
      candidate === null &&
      transitionCandidate === null &&
      consumedStateCandidate === null &&
      candidateRemainingUnits.length === trustedStateUnits.length - 1 &&
      canConsumeRemainingUnitsInOrder(
        actualState,
        moves.slice(offset + 1),
        candidateRemainingUnits,
        settings,
      ) &&
      trustedStateUnits[0]
        ? candidateFromCodeUnit(trustedStateUnits[0])
        : null;
    const actualCandidate =
      consumedStateCandidate ??
      (transitionCandidateIsStrong ? transitionCandidate : null) ??
      unitCountCandidate;
    const stateAdvanced = candidateChangedCubies < trustedChangedCubies;
    const candidateMadeProgress =
      candidateRemainingUnits.length < trustedStateUnits.length ||
      candidateChangedCubies < trustedChangedCubies;
    const acceptedCandidate =
      actualCandidate ??
      (outcome === "dnf" || stateAdvanced ? candidate : null);
    if (
      outcome === "completed" &&
      acceptedCandidate &&
      !candidateMadeProgress
    ) {
      // Do not let a rejected incidental cycle hide later valid units.
      segmentMoves = [];
      segmentDelta = solvedState;
      recoveredAfterRejectedCandidate = true;
      continue;
    }
    if (!acceptedCandidate) {
      continue;
    }
    // A DNF boundary inferred only from the remaining-state suffix is the
    // last trusted boundary. Do not slide through the later error moves and
    // accept accidental suffix matches as more completed cycles.
    const usedDnfStateFallback =
      outcome === "dnf" &&
      candidate === null &&
      consumedStateCandidate !== null;

    let boundaryOffset = offset;
    let boundaryMove = move;
    let boundaryActualState = actualState;
    let boundaryRemainingUnits = candidateRemainingUnits;
    let boundaryChangedCubies = candidateChangedCubies;
    let boundaryCorrectionMoves = normalizedActual.correctionMoves;
    let lookaheadActualState = actualState;
    let lookaheadSegmentDelta = segmentDelta;
    // Bluetooth whole-cube rotations arrive as up to three outer/slice
    // events. Keep that return-to-the-same-cubies tail in the current step.
    for (
      let lookaheadOffset = offset + 1;
      lookaheadOffset < Math.min(moves.length, offset + 4);
      lookaheadOffset += 1
    ) {
      const lookaheadMove = moves[lookaheadOffset];
      lookaheadActualState = lookaheadActualState.applyMove(
        lookaheadMove.move,
      );
      lookaheadSegmentDelta = lookaheadSegmentDelta.applyMove(
        lookaheadMove.move,
      );
      if (
        hasSameCubies(
          normalizedSegment.state,
          normalizeCubeOrientation(lookaheadSegmentDelta).state,
        )
      ) {
        boundaryOffset = lookaheadOffset;
        boundaryMove = lookaheadMove;
        boundaryActualState = lookaheadActualState;
        boundaryRemainingUnits = stateCodeUnits(
          lookaheadActualState,
          settings,
        );
        boundaryChangedCubies = changedCubies(
          normalizeCubeOrientation(lookaheadActualState).state,
        );
        boundaryCorrectionMoves = normalizeCubeOrientation(
          lookaheadActualState,
        ).correctionMoves;
      }
    }
    const boundaryCandidate = acceptedCandidate;

    const id = `bld-${detectedSteps.length + 1}` as const;
    const unit = createBldCodeUnit({
      id: `player-${detectedSteps.length + 1}`,
      kind: codeUnitKind(boundaryCandidate.kind),
      edgeTargets: boundaryCandidate.edgeTargets,
      cornerTargets: boundaryCandidate.cornerTargets,
      source: "player",
      stepId: id,
    });
    const startMove = moves[segmentStartOffset];
    detectedSteps.push({
      id,
      kind: boundaryCandidate.kind,
      label: unit.label,
      edgeTargets: [...boundaryCandidate.edgeTargets],
      cornerTargets: [...boundaryCandidate.cornerTargets],
      startMoveIndex: startMove?.index ?? move.index,
      endMoveIndex: boundaryMove.index,
      startMs: previousEndMs,
      endMs: boundaryMove.tMs,
    });
    playerUnits.push(unit);
    actualState = boundaryActualState;
    lastTrustedActualState = boundaryActualState;
    lastTrustedState = normalizeCubeOrientation(boundaryActualState).state;
    lastTrustedCorrectionMoves = boundaryCorrectionMoves;
    trustedStateUnits = boundaryRemainingUnits;
    trustedChangedCubies = boundaryChangedCubies;
    trustedThroughMoveIndex = boundaryMove.index;
    previousEndMs = boundaryMove.tMs;
    segmentStartOffset = boundaryOffset + 1;
    segmentMoves = [];
    segmentDelta = solvedState;
    offset = boundaryOffset;
    if (usedDnfStateFallback && segmentStartOffset < moves.length) {
      forcedUnrecognizedTail = true;
      break;
    }
  }

  if (
    outcome === "completed" &&
    segmentStartOffset < moves.length &&
    changedCubies(normalizeCubeOrientation(actualState).state) === 0
  ) {
    const tailMoves = moves.slice(segmentStartOffset);
    const recoveredBoundaries = recoverCompletedSuffixBoundaries(
      lastTrustedActualState,
      tailMoves,
      trustedStateUnits,
      settings,
    );
    if (recoveredBoundaries) {
      let recoveredStartOffset = segmentStartOffset;
      for (let index = 0; index < trustedStateUnits.length; index += 1) {
        const expectedUnit = trustedStateUnits[index];
        const boundaryOffset = segmentStartOffset + recoveredBoundaries[index];
        const boundaryMove = moves[boundaryOffset];
        const id = `bld-${detectedSteps.length + 1}` as const;
        const candidate = candidateFromCodeUnit(expectedUnit);
        const unit = createBldCodeUnit({
          id: `player-${detectedSteps.length + 1}`,
          kind: codeUnitKind(candidate.kind),
          edgeTargets: candidate.edgeTargets,
          cornerTargets: candidate.cornerTargets,
          source: "player",
          stepId: id,
        });
        detectedSteps.push({
          id,
          kind: candidate.kind,
          label: unit.label,
          edgeTargets: [...candidate.edgeTargets],
          cornerTargets: [...candidate.cornerTargets],
          startMoveIndex: moves[recoveredStartOffset]?.index ?? boundaryMove.index,
          endMoveIndex: boundaryMove.index,
          startMs: previousEndMs,
          endMs: boundaryMove.tMs,
        });
        playerUnits.push(unit);
        previousEndMs = boundaryMove.tMs;
        recoveredStartOffset = boundaryOffset + 1;
      }
      trustedThroughMoveIndex = moves.at(-1)!.index;
      trustedStateUnits = [];
      segmentStartOffset = moves.length;
      segmentMoves = [];
      segmentDelta = solvedState;
    }
  }

  const hasTail = segmentStartOffset < moves.length;
  const normalizedTail = normalizeCubeOrientation(segmentDelta);
  const tailChangedCubies =
    changedCubieCount(orbitData(normalizedTail.state, "EDGES")) +
    changedCubieCount(orbitData(normalizedTail.state, "CORNERS"));
  const orientationOnlyTail =
    hasTail && !forcedUnrecognizedTail && tailChangedCubies === 0;
  if (orientationOnlyTail) {
    lastTrustedState = normalizeCubeOrientation(actualState).state;
    trustedThroughMoveIndex = moves.at(-1)!.index;
    const lastStep = detectedSteps.at(-1);
    if (lastStep) {
      lastStep.endMoveIndex = moves.at(-1)!.index;
      lastStep.endMs = durationMs;
    }
  }
  const hasUnrecognizedTail =
    hasTail && (forcedUnrecognizedTail || !orientationOnlyTail);
  if (hasUnrecognizedTail && outcome === "dnf") {
    const firstTailMove = moves[segmentStartOffset];
    detectedSteps.push({
      id: "bld-error",
      kind: "bld-error",
      label: "错误",
      edgeTargets: [],
      cornerTargets: [],
      startMoveIndex: firstTailMove.index,
      endMoveIndex: moves.at(-1)!.index,
      startMs: previousEndMs,
      endMs: durationMs,
    });
  } else if (hasUnrecognizedTail) {
    diagnostics.push(BLD_COMPLETED_UNRECOGNIZED_TAIL);
    const lastStep = detectedSteps.at(-1);
    if (lastStep) {
      lastStep.endMoveIndex = moves.at(-1)!.index;
      lastStep.endMs = durationMs;
    }
  }

  let inferredUnits: BldCodeUnit[] = [];
  if (
    outcome === "dnf" ||
    (hasUnrecognizedTail && recoveredAfterRejectedCandidate)
  ) {
    try {
      const inferred = createBldCodeUnitsFromSolveCode(
        encodeBldState(lastTrustedState, settings),
        "inferred",
      );
      inferredUnits = inferred.units;
      diagnostics.push(...inferred.diagnostics);
    } catch {
      diagnostics.push(BLD_INFERRED_CODE_FAILED);
    }
  }

  return {
    detectedSteps,
    progress: {
      version: 1,
      units: [...playerUnits, ...inferredUnits],
      trustedThroughMoveIndex,
      errorStepId:
        hasUnrecognizedTail && outcome === "dnf"
          ? "bld-error"
          : undefined,
    },
    diagnostics,
  };
}
