import type { AnalysisCandidate } from "../analysis/analysisTypes";
import { CFOP_FRAMES } from "../cfop/cfopFrame";

const ORBIT_SIZES = {
  EDGES: 12,
  CORNERS: 8,
  CENTERS: 6,
} as const;

function serializeOrbit(
  orbitName: keyof typeof ORBIT_SIZES,
  highlightedPieces: ReadonlySet<number>,
): string {
  const pieces = Array.from(
    { length: ORBIT_SIZES[orbitName] },
    (_, index) => (highlightedPieces.has(index) ? "-" : "I"),
  ).join("");
  return `${orbitName}:${pieces}`;
}

export const FULL_ANALYSIS_STICKERING_MASK = [
  "EDGES:------------",
  "CORNERS:--------",
  "CENTERS:------",
].join(",");

export function createKeyPieceStickeringMask(
  candidate: AnalysisCandidate,
): string {
  const frame = CFOP_FRAMES[candidate.crossColor];
  const highlightedEdges = new Set(
    frame.crossEdges.map((target) => target.piece),
  );
  const highlightedCorners = new Set<number>();
  const highlightedCenters = new Set(
    candidate.crossColor === "white"
      ? [0, 1, 2, 3, 4]
      : [1, 2, 3, 4, 5],
  );

  if (candidate.kind === "xcross" && candidate.slotId) {
    const slot = frame.f2lSlots.find(
      (candidateSlot) => candidateSlot.id === candidate.slotId,
    );
    if (slot) {
      highlightedEdges.add(slot.edge.piece);
      highlightedCorners.add(slot.corner.piece);
    }
  }

  return [
    serializeOrbit("EDGES", highlightedEdges),
    serializeOrbit("CORNERS", highlightedCorners),
    serializeOrbit("CENTERS", highlightedCenters),
  ].join(",");
}
