import type { GyroTurn } from "../input/bluetoothGyroTracker";
import { BluetoothFaceMapper } from "../input/bluetoothFaceMapper";
import { combineDoubleTurn } from "../input/moveInputCombiner";
import type { OuterFace } from "../orientation/fixedOrientation";
import type { CubeQuaternion } from "../types/input";
import type { TimedCubeRotation, TimedMove } from "../types/moves";
import { fittedLayerTime, matchBluetoothWideTurns } from "./matchBluetoothWideTurns";

export function recordBluetoothRotations({
  layerTurns,
  gyroTurns,
  startedAt,
  initialPoseAt = -Infinity,
  endedAt,
  durationMs,
  initialMapping,
  automatic,
  calibrated,
}: {
  layerTurns: readonly TimedMove[];
  gyroTurns: readonly GyroTurn[];
  startedAt: number;
  initialPoseAt?: number;
  endedAt: number;
  durationMs: number;
  initialMapping?: Readonly<Record<OuterFace, OuterFace>>;
  automatic: boolean;
  calibrated: boolean;
}): { moves: TimedMove[]; rotations: TimedCubeRotation[]; startingPose?: CubeQuaternion } | null {
  const unusedTurns = gyroTurns.filter((turn) => turn.sliceUses === 0);
  const wideMatches = matchBluetoothWideTurns({
    layerTurns, gyroTurns: unusedTurns, startedAt, endedAt, initialPoseAt, initialMapping, automatic,
  });
  const wideByFirstLayer = new Map(wideMatches.map((match) => [match.firstLayer, match]));
  const firstWide = automatic && calibrated ? wideByFirstLayer.get(0) : undefined;
  const representedPoseAt = firstWide?.turn.startedAt ?? initialPoseAt;
  const wideGyroTurns = new Set(wideMatches.map((match) => match.turn));
  const wholeTurns = unusedTurns.filter(
    (turn) => !wideGyroTurns.has(turn) && turn.at > representedPoseAt &&
      turn.at >= startedAt && turn.at <= endedAt,
  );
  if (!wholeTurns.length && !wideMatches.length) {
    return null;
  }

  const frame = new BluetoothFaceMapper(initialMapping);
  const moves: TimedMove[] = [];
  const rotations: TimedCubeRotation[] = [];
  let nextTurn = 0;
  function appendRotations(until: number, nextLayerTimeMs: number): void {
    const previous = moves.at(-1);
    const previousAt = previous ? fittedLayerTime(previous, startedAt) : startedAt;
    const previousTimeMs = previous?.tMs ?? 0;
    while (nextTurn < wholeTurns.length && wholeTurns[nextTurn].at <= until) {
      const turn = wholeTurns[nextTurn++];
      // Place host-timed samples within the surrounding fitted layer timestamps.
      const progress = until > previousAt
        ? Math.max(0, (turn.at - previousAt) / (until - previousAt))
        : 0;
      const tMs = previousTimeMs + (nextLayerTimeMs - previousTimeMs) * progress;
      rotations.push({
        move: frame.mapRotation(turn.move),
        tMs,
        beforeMoveIndex: moves.length,
      });
    }
  }

  for (let index = 0; index < layerTurns.length; index += 1) {
    const wide = wideByFirstLayer.get(index);
    const layer = wide?.layer ?? layerTurns[index];
    appendRotations(fittedLayerTime(layer, startedAt), layer.tMs);
    const move = { ...layer, index: moves.length };
    const previousRotation = rotations.at(-1);
    const followsWide = previousRotation?.wideTurn &&
      previousRotation.beforeMoveIndex === moves.length - 1;
    const combined = !wide && !followsWide && previousRotation?.beforeMoveIndex !== moves.length
      ? combineDoubleTurn(moves.at(-1), move)
      : null;
    if (wide) {
      rotations.push({
        move: wide.rotation,
        tMs: move.tMs,
        beforeMoveIndex: move.index,
        wideTurn: true,
      });
      index = wide.lastLayer;
    }
    if (combined) {
      moves[moves.length - 1] = combined;
    } else {
      moves.push(move);
    }
    frame.applySliceMove(layer.move);
  }
  appendRotations(endedAt, durationMs);
  return { moves, rotations, startingPose: firstWide?.turn.poseBefore };
}
