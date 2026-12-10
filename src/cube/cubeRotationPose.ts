import { Quaternion } from "three/src/math/Quaternion.js";
import type { CubeQuaternion } from "../types/input";
import type { CubeRotation } from "../types/moves";
import { formatTurn } from "./cubeRotation";

export const cubeRotationOffsets = (["x", "y", "z"] as const).flatMap((axis) =>
  ([1, -1, 2] as const).map((amount) => {
    // Clockwise when viewed from the positive face is a negative angle.
    const halfAngle = -amount * Math.PI / 4;
    const offset = new Quaternion(0, 0, 0, Math.cos(halfAngle));
    offset[axis] = Math.sin(halfAngle);
    return { move: formatTurn(axis, amount), offset };
  }),
);

// Every orthogonal cube pose can be reached in at most two axis rotations.
const startPoses = [
  { moves: [], pose: new Quaternion() },
  ...cubeRotationOffsets.map(({ move, offset }) => ({ moves: [move], pose: offset })),
  ...cubeRotationOffsets.flatMap((first) =>
    cubeRotationOffsets
      .filter((second) => second.move[0] !== first.move[0])
      .map((second) => ({
        moves: [first.move, second.move],
        pose: second.offset.clone().multiply(first.offset),
      })),
  ),
];

export function closestStartingRotations(
  calibration: CubeQuaternion,
  sample: CubeQuaternion,
  setupOrientation: string,
): CubeRotation[] {
  const logicalCenterFrame = new Quaternion();
  for (const token of setupOrientation.split(" ")) {
    const rotation = cubeRotationOffsets.find(({ move }) => move === token);
    if (rotation) {
      logicalCenterFrame.premultiply(rotation.offset);
    }
  }
  // The calibrated sample describes the color centers, including any BLD setup orientation.
  const heldPose = new Quaternion(...calibration).multiply(new Quaternion(...sample))
    .multiply(logicalCenterFrame.invert()).normalize();
  let bestMoves: CubeRotation[] = [];
  let bestMatch = -1;
  for (const { moves, pose } of startPoses) {
    const match = Math.abs(heldPose.dot(pose));
    if (match > bestMatch + 1e-8) {
      bestMoves = moves;
      bestMatch = match;
    }
  }
  return [...bestMoves];
}
