import type {
  CubeColor,
  FixedOrientation,
} from "../bld/bldTypes";
import type { Face } from "../types/moves";

export type OuterFace = Exclude<Face, "M" | "S" | "E">;

export interface ResolvedFixedOrientation {
  up: CubeColor;
  front: CubeColor;
  rotationAlg: string;
  deviceFaceToLogicalFace: Readonly<Record<OuterFace, OuterFace>>;
  logicalFaceColors: Readonly<Record<OuterFace, CubeColor>>;
}

const FACE_ORDER: readonly OuterFace[] = ["U", "L", "F", "R", "B", "D"];
const CENTER_COLORS: readonly CubeColor[] = [
  "white",
  "orange",
  "green",
  "red",
  "blue",
  "yellow",
];

export const CUBE_COLOR_LABELS: Record<CubeColor, string> = {
  white: "白色",
  yellow: "黄色",
  green: "绿色",
  blue: "蓝色",
  red: "红色",
  orange: "橙色",
};

const ROTATION_PERMUTATIONS: Record<"x" | "y" | "z", readonly number[]> = {
  x: [2, 1, 5, 3, 0, 4],
  y: [0, 2, 3, 4, 1, 5],
  z: [1, 5, 2, 0, 4, 3],
};

const OPPOSITE_COLORS: Record<CubeColor, CubeColor> = {
  white: "yellow",
  yellow: "white",
  green: "blue",
  blue: "green",
  red: "orange",
  orange: "red",
};

interface OrientationCandidate {
  pieces: number[];
  moves: string[];
}

function orientationKey(pieces: readonly number[]): string {
  return pieces.join(",");
}

function applyRotation(
  pieces: readonly number[],
  move: keyof typeof ROTATION_PERMUTATIONS,
): number[] {
  return ROTATION_PERMUTATIONS[move].map((source) => pieces[source]);
}

function buildOrientations(): OrientationCandidate[] {
  const queue: OrientationCandidate[] = [{
    pieces: [0, 1, 2, 3, 4, 5],
    moves: [],
  }];
  const result: OrientationCandidate[] = [];
  const seen = new Set<string>();
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) {
      break;
    }
    const key = orientationKey(current.pieces);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(current);
    for (const move of ["x", "y", "z"] as const) {
      queue.push({
        pieces: applyRotation(current.pieces, move),
        moves: [...current.moves, move],
      });
    }
  }
  return result;
}

const ORIENTATIONS = buildOrientations();

export function oppositeColor(color: CubeColor): CubeColor {
  return OPPOSITE_COLORS[color];
}

export function isValidFixedOrientation(
  orientation: FixedOrientation,
): boolean {
  return (
    orientation.up !== orientation.front &&
    oppositeColor(orientation.up) !== orientation.front
  );
}

export function validFrontColors(up: CubeColor): CubeColor[] {
  return CENTER_COLORS.filter(
    (color) => color !== up && color !== oppositeColor(up),
  );
}

export function resolveFixedOrientation(
  orientation: FixedOrientation,
): ResolvedFixedOrientation {
  if (!isValidFixedOrientation(orientation)) {
    throw new Error("朝前颜色必须与朝上颜色相邻");
  }
  const candidate = ORIENTATIONS.find(
    ({ pieces }) =>
      CENTER_COLORS[pieces[0]] === orientation.up &&
      CENTER_COLORS[pieces[2]] === orientation.front,
  );
  if (!candidate) {
    throw new Error("无法建立所选固定朝向");
  }
  const deviceFaceToLogicalFace = {} as Record<OuterFace, OuterFace>;
  const logicalFaceColors = {} as Record<OuterFace, CubeColor>;
  candidate.pieces.forEach((pieceIndex, logicalIndex) => {
    const physicalFace = FACE_ORDER[pieceIndex];
    const logicalFace = FACE_ORDER[logicalIndex];
    deviceFaceToLogicalFace[physicalFace] = logicalFace;
    logicalFaceColors[logicalFace] = CENTER_COLORS[pieceIndex];
  });
  return {
    up: orientation.up,
    front: orientation.front,
    rotationAlg: candidate.moves.join(" "),
    deviceFaceToLogicalFace,
    logicalFaceColors,
  };
}

export function allFixedOrientations(): ResolvedFixedOrientation[] {
  return ORIENTATIONS.map(({ pieces }) =>
    resolveFixedOrientation({
      up: CENTER_COLORS[pieces[0]],
      front: CENTER_COLORS[pieces[2]],
    }),
  );
}
