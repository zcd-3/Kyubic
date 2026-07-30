import type { CfopCrossColor } from "../types/records";
import type { AnalysisSlotId } from "./analysisTypes";

const X2_FAMILY_MAP: Record<string, string> = {
  U: "D",
  D: "U",
  F: "B",
  B: "F",
  R: "R",
  L: "L",
  M: "M",
  E: "E",
  S: "S",
  x: "x",
  y: "y",
  z: "z",
};

const X2_INVERTED_FAMILIES = new Set(["E", "S", "y", "z"]);

const X2_SLOT_MAP: Record<AnalysisSlotId, AnalysisSlotId> = {
  "front-right": "back-right",
  "front-left": "back-left",
  "back-left": "front-left",
  "back-right": "front-right",
};

export const XCROSS_TARGETS: ReadonlyArray<{
  prefix: string;
  slotId: AnalysisSlotId;
}> = [
  { prefix: "", slotId: "front-left" },
  { prefix: "y ", slotId: "back-left" },
  { prefix: "y2 ", slotId: "back-right" },
  { prefix: "y y y ", slotId: "front-right" },
];

export function orientScrambleForCrossColor(
  scramble: string,
  color: CfopCrossColor,
): string {
  return orientAlgForCrossColor(scramble, color);
}

export function orientAlgForCrossColor(
  alg: string,
  color: CfopCrossColor,
): string {
  const normalized = alg.trim().replace(/\s+/g, " ");
  if (color === "yellow" || normalized === "") {
    return normalized;
  }
  return normalized
    .split(" ")
    .map((token) => {
      const match = /^([UDFBRLMESxyz])(2|')?$/.exec(token);
      if (!match) {
        throw new Error(`白底分析不支持动作: ${token}`);
      }
      const [, family, suffix = ""] = match;
      const mappedFamily = X2_FAMILY_MAP[family];
      const mappedSuffix =
        X2_INVERTED_FAMILIES.has(family) && suffix !== "2"
          ? suffix === "'"
            ? ""
            : "'"
          : suffix;
      return `${mappedFamily}${mappedSuffix}`;
    })
    .join(" ");
}

export function viewerSetupAlg(
  orientedScramble: string,
  color: CfopCrossColor,
): string {
  return color === "white"
    ? `x2 ${orientedScramble}`.trim()
    : orientedScramble;
}

export function viewerSlotIdForCrossColor(
  orientedSlotId: AnalysisSlotId,
  color: CfopCrossColor,
): AnalysisSlotId {
  return color === "white"
    ? X2_SLOT_MAP[orientedSlotId]
    : orientedSlotId;
}

export function countHtmMoves(alg: string): number {
  const normalized = alg.trim();
  return normalized === "" ? 0 : normalized.split(/\s+/).length;
}
