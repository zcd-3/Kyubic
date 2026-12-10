import {
  formatTurn,
  parseCubeRotation,
  rotationForSlice,
  sliceForRotation,
} from "../cube/cubeRotation";
import { normalizeMove } from "../cube/moveNormalizer";
import type { CubeRotation, CubeRotationAxis, Face, MoveInputEvent } from "../types/moves";

type OuterFace = Exclude<Face, "M" | "S" | "E">;
type SliceFace = Extract<Face, "M" | "S" | "E">;

const OUTER_FACES: readonly OuterFace[] = [
  "U",
  "D",
  "L",
  "R",
  "F",
  "B",
];

const SLICE_CENTER_CYCLES: Record<
  SliceFace,
  readonly OuterFace[]
> = {
  M: ["U", "F", "D", "B"],
  S: ["U", "R", "D", "L"],
  E: ["L", "F", "R", "B"],
};

const POSITIVE_AXIS_FACE = { x: "R", y: "U", z: "F" } as const;
const FACE_ROTATIONS = {
  R: ["x", 1], L: ["x", -1],
  U: ["y", 1], D: ["y", -1],
  F: ["z", 1], B: ["z", -1],
} as const satisfies Record<OuterFace, readonly [CubeRotationAxis, 1 | -1]>;

export class BluetoothFaceMapper {
  private initialMapping: Record<OuterFace, OuterFace>;
  private deviceFaceToWorldFace: Record<OuterFace, OuterFace>;

  constructor(
    initialMapping: Readonly<Record<OuterFace, OuterFace>> = {
      U: "U",
      D: "D",
      L: "L",
      R: "R",
      F: "F",
      B: "B",
    },
  ) {
    this.initialMapping = { ...initialMapping };
    this.deviceFaceToWorldFace = { ...initialMapping };
  }

  reset(): void {
    this.deviceFaceToWorldFace = { ...this.initialMapping };
  }

  setInitialMapping(
    mapping: Readonly<Record<OuterFace, OuterFace>>,
  ): void {
    this.initialMapping = { ...mapping };
    this.reset();
  }

  mapEvent(event: MoveInputEvent): MoveInputEvent {
    const move = normalizeMove(event.move);
    if (!OUTER_FACES.includes(move.family as OuterFace)) {
      return event;
    }
    const worldFace = this.deviceFaceToWorldFace[move.family as OuterFace];
    return {
      ...event,
      move: formatTurn(worldFace, move.amount),
    };
  }

  mapMove(move: string): string {
    const normalized = normalizeMove(move);
    const slice = rotationForSlice(normalized);
    if (slice) {
      return sliceForRotation(this.mapRotation(slice));
    }
    const { family, amount } = normalized;
    return formatTurn(this.deviceFaceToWorldFace[family as OuterFace], amount);
  }

  mapRotation(move: CubeRotation): CubeRotation {
    const { axis, amount } = parseCubeRotation(move);
    const worldFace = this.deviceFaceToWorldFace[POSITIVE_AXIS_FACE[axis]];
    const [worldAxis, sign] = FACE_ROTATIONS[worldFace];
    return formatTurn(worldAxis, amount === 2 ? amount : sign * amount);
  }

  applyRotation(move: CubeRotation): void {
    this.applySliceMove(sliceForRotation(move));
  }

  applySliceMove(move: string): void {
    const normalized = normalizeMove(move);
    if (!["M", "S", "E"].includes(normalized.family)) {
      return;
    }
    const family = normalized.family as SliceFace;
    const turns =
      normalized.amount === -1 ? 3 : normalized.amount;
    for (let turn = 0; turn < turns; turn += 1) {
      this.rotateWorldPositions(SLICE_CENTER_CYCLES[family]);
    }
  }

  getMapping(): Readonly<Record<OuterFace, OuterFace>> {
    return { ...this.deviceFaceToWorldFace };
  }

  private rotateWorldPositions(
    cycle: readonly OuterFace[],
  ): void {
    const nextPosition = new Map<OuterFace, OuterFace>();
    cycle.forEach((position, index) => {
      nextPosition.set(position, cycle[(index + 1) % cycle.length]);
    });
    for (const deviceFace of OUTER_FACES) {
      const currentPosition =
        this.deviceFaceToWorldFace[deviceFace];
      this.deviceFaceToWorldFace[deviceFace] =
        nextPosition.get(currentPosition) ?? currentPosition;
    }
  }
}
