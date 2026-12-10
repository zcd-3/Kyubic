import { BluetoothFaceMapper } from "../input/bluetoothFaceMapper";
import { wideTurnFromParts } from "../cube/wideTurn";
import type { TimedMove } from "../types/moves";
import type { SolveRecord } from "../types/records";

export function replayMoves(record: SolveRecord): TimedMove[] {
  const rotations = record.rotations ?? [];
  const initialRotations = record.initialRotations ?? [];
  if (!rotations.length && !initialRotations.length) {
    return record.moves;
  }

  const frame = new BluetoothFaceMapper();
  initialRotations.forEach((move) => frame.applyRotation(move));
  const moves: TimedMove[] = [];
  let nextRotation = 0;
  for (let index = 0; index <= record.moves.length; index += 1) {
    const layer = record.moves[index];
    let hasWideTurn = false;
    while (rotations[nextRotation]?.beforeMoveIndex === index) {
      const rotation = rotations[nextRotation++];
      const move = frame.mapRotation(rotation.move);
      const wide = rotation.wideTurn && layer
        ? wideTurnFromParts(move, frame.mapMove(layer.move))
        : null;
      if (wide && layer) {
        moves.push({ ...layer, index: moves.length, move: wide });
        hasWideTurn = true;
      } else {
        moves.push({ index: moves.length, move, tMs: rotation.tMs });
      }
      frame.applyRotation(move);
    }
    if (layer && !hasWideTurn) {
      moves.push({ ...layer, index: moves.length, move: frame.mapMove(layer.move) });
    }
  }
  return moves;
}

export function replayAlgorithm(record: SolveRecord, moves = replayMoves(record)): string {
  return moves === record.moves
    ? record.solutionAlg
    : moves.map((move) => move.move).join(" ");
}
