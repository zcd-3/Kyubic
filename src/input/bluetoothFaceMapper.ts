import { normalizeMove } from "../cube/moveNormalizer";
import type { Face, MoveInputEvent } from "../types/moves";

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

function notationFor(
  family: OuterFace,
  amount: -1 | 1 | 2,
): string {
  if (amount === -1) {
    return `${family}'`;
  }
  if (amount === 2) {
    return `${family}2`;
  }
  return family;
}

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
    const worldFace =
      this.deviceFaceToWorldFace[move.family as OuterFace];
    return {
      ...event,
      move: notationFor(worldFace, move.amount),
    };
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
