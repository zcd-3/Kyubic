import type {
  BldLetterScheme,
  BldSolveCode,
  CornerBufferSticker,
  EdgeBufferSticker,
} from "./bldTypes";
import type {
  BldCodeUnit,
  BldCodeUnitKind,
  BldCodeUnitSource,
  BldStepId,
} from "./bldProgressTypes";

export const BLD_CODE_PARITY_MISMATCH =
  "bld-code-parity-mismatch";

function labelForUnit(
  kind: BldCodeUnitKind,
  edgeTargets: readonly string[],
  cornerTargets: readonly string[],
): string {
  const pairs = (targets: readonly string[]) =>
    Array.from(
      { length: Math.ceil(targets.length / 2) },
      (_, index) => targets.slice(index * 2, index * 2 + 2).join(""),
    ).join(" ");
  switch (kind) {
    case "edge-cycle":
      return `棱${pairs(edgeTargets)}`;
    case "corner-cycle":
      return `角${pairs(cornerTargets)}`;
    case "parity":
      return "奇偶";
  }
}

export function formatBldCodeUnitLabel(
  unit: BldCodeUnit,
  letters: BldLetterScheme,
): string {
  return labelForUnit(
    unit.kind,
    unit.edgeTargets.map(
      (target) => letters.edges[target as EdgeBufferSticker],
    ),
    unit.cornerTargets.map(
      (target) => letters.corners[target as CornerBufferSticker],
    ),
  );
}

export function createBldCodeUnit({
  id,
  kind,
  edgeTargets = [],
  cornerTargets = [],
  source,
  stepId,
}: {
  id: string;
  kind: BldCodeUnitKind;
  edgeTargets?: readonly string[];
  cornerTargets?: readonly string[];
  source: BldCodeUnitSource;
  stepId?: BldStepId;
}): BldCodeUnit {
  const normalizedEdges = [...edgeTargets];
  const normalizedCorners = [...cornerTargets];
  return {
    id,
    kind,
    label: labelForUnit(kind, normalizedEdges, normalizedCorners),
    edgeTargets: normalizedEdges,
    cornerTargets: normalizedCorners,
    source,
    stepId,
  };
}

export interface BldCodeUnitsResult {
  units: BldCodeUnit[];
  diagnostics: string[];
}

export function createBldCodeUnitsFromSolveCode(
  code: Pick<BldSolveCode, "edges" | "corners">,
  source: BldCodeUnitSource = "inferred",
): BldCodeUnitsResult {
  const edges = [...code.edges];
  const corners = [...code.corners];
  const edgeOdd = edges.length % 2 === 1;
  const cornerOdd = corners.length % 2 === 1;
  const diagnostics: string[] = [];
  let parityTargets:
    | { edge: string; corner: string }
    | undefined;

  if (edgeOdd && cornerOdd) {
    parityTargets = {
      edge: edges.pop()!,
      corner: corners.pop()!,
    };
  } else if (edgeOdd || cornerOdd) {
    diagnostics.push(BLD_CODE_PARITY_MISMATCH);
    if (edgeOdd) {
      edges.pop();
    }
    if (cornerOdd) {
      corners.pop();
    }
  }

  const units: BldCodeUnit[] = [];
  let ordinal = 1;
  for (let index = 0; index < edges.length; index += 2) {
    units.push(
      createBldCodeUnit({
        id: `${source}-${ordinal++}`,
        kind: "edge-cycle",
        edgeTargets: edges.slice(index, index + 2),
        source,
      }),
    );
  }
  for (let index = 0; index < corners.length; index += 2) {
    units.push(
      createBldCodeUnit({
        id: `${source}-${ordinal++}`,
        kind: "corner-cycle",
        cornerTargets: corners.slice(index, index + 2),
        source,
      }),
    );
  }
  if (parityTargets) {
    units.push(
      createBldCodeUnit({
        id: `${source}-${ordinal}`,
        kind: "parity",
        edgeTargets: [parityTargets.edge],
        cornerTargets: [parityTargets.corner],
        source,
      }),
    );
  }

  return { units, diagnostics };
}
