import type { TwistyPlayer } from "cubing/twisty";
import type { CubeQuaternion } from "../types/input";

type PuzzleObject = Awaited<
  ReturnType<TwistyPlayer["experimentalCurrentThreeJSPuzzleObject"]>
>;

export function createCubeOrientationView(
  puzzle: PuzzleObject,
  scheduleRender: () => void,
) {
  // cubing.js stores the rendered centers in U, L, F, R, B, D order.
  const { pieces } = puzzle as PuzzleObject & {
    pieces?: { CENTERS?: PuzzleObject[] };
  };
  const whiteCenter = pieces?.CENTERS?.[0];
  const greenCenter = pieces?.CENTERS?.[2];
  if (!whiteCenter || !greenCenter) {
    return null;
  }

  const initialRotation = puzzle.quaternion.clone();
  const devicePose = initialRotation.clone();
  const alignment = initialRotation.clone();
  const centerRotation = initialRotation.clone();
  const up = whiteCenter.position.clone();
  const front = up.clone();
  const right = up.clone();
  const basis = whiteCenter.matrix.clone();
  let calibrated = false;

  const readCenterRotation = () => {
    up.setFromMatrixPosition(whiteCenter.matrix).normalize();
    front.setFromMatrixPosition(greenCenter.matrix).normalize();
    right.crossVectors(up, front).normalize();
    front.crossVectors(right, up);
    return centerRotation.setFromRotationMatrix(basis.makeBasis(right, up, front));
  };

  function refresh(): void {
    if (calibrated) {
      // Slice animations also move the centers. The sensor already tracks that rotation.
      puzzle.quaternion.copy(alignment)
        .multiply(devicePose)
        .multiply(readCenterRotation().invert());
    }
  }

  return {
    get calibrated() {
      return calibrated;
    },
    calibrate(orientation: CubeQuaternion): CubeQuaternion {
      devicePose.set(...orientation).normalize();
      alignment.copy(puzzle.quaternion)
        .multiply(readCenterRotation())
        .multiply(devicePose.clone().invert());
      calibrated = true;
      return [alignment.x, alignment.y, alignment.z, alignment.w];
    },
    update(orientation: CubeQuaternion) {
      if (!calibrated) {
        return;
      }
      devicePose.set(...orientation).normalize();
      refresh();
      scheduleRender();
    },
    clear() {
      if (calibrated) {
        calibrated = false;
        puzzle.quaternion.copy(initialRotation);
        scheduleRender();
      }
    },
    refresh,
  };
}
