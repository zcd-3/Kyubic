import type {
  CfopFrame,
  F2LSlotDefinition,
  PieceTarget,
} from "./cfopTypes";

function edge(position: number): PieceTarget {
  return {
    orbit: "EDGES",
    position,
    piece: position,
    orientation: 0,
  };
}

function corner(position: number): PieceTarget {
  return {
    orbit: "CORNERS",
    position,
    piece: position,
    orientation: 0,
  };
}

function slot(
  id: F2LSlotDefinition["id"],
  cornerPosition: number,
  edgePosition: number,
): F2LSlotDefinition {
  return {
    id,
    corner: corner(cornerPosition),
    edge: edge(edgePosition),
  };
}

// cubing.js 3x3 Reid order:
// edges UF UR UB UL DF DR DB DL FR FL BR BL
// corners UFR URB UBL ULF DRF DFL DLB DBR
export const WHITE_CROSS_FRAME: CfopFrame = {
  id: "white-cross",
  crossColor: "white",
  crossEdges: [edge(0), edge(1), edge(2), edge(3)],
  f2lSlots: [
    slot("front-right", 0, 8),
    slot("back-right", 1, 10),
    slot("back-left", 2, 11),
    slot("front-left", 3, 9),
  ],
  lastLayerEdges: [edge(4), edge(5), edge(6), edge(7)],
  lastLayerCorners: [corner(4), corner(5), corner(6), corner(7)],
};

export const YELLOW_CROSS_FRAME: CfopFrame = {
  id: "yellow-cross",
  crossColor: "yellow",
  crossEdges: [edge(4), edge(5), edge(6), edge(7)],
  f2lSlots: [
    slot("front-right", 4, 8),
    slot("front-left", 5, 9),
    slot("back-left", 6, 11),
    slot("back-right", 7, 10),
  ],
  lastLayerEdges: [edge(0), edge(1), edge(2), edge(3)],
  lastLayerCorners: [corner(0), corner(1), corner(2), corner(3)],
};

export const CFOP_FRAMES = {
  white: WHITE_CROSS_FRAME,
  yellow: YELLOW_CROSS_FRAME,
} as const;
