import { normalizeMove } from "../cube/moveNormalizer";
import { isCubeRotation } from "../cube/cubeRotation";
import { wideTurnFromParts } from "../cube/wideTurn";
import {
  CORNER_BUFFER_STICKERS,
  CUBE_COLORS,
  EDGE_BUFFER_STICKERS,
  type CubeColor,
} from "../bld/bldTypes";
import { oppositeColor } from "../orientation/fixedOrientation";
import { ROUX_STEP_ORDER } from "../roux/rouxTypes";
import { normalizeBldSettings } from "../settings/appSettings";
import type { SolveRecord } from "../types/records";

type ObjectValue = Record<string, unknown>;
const object = (value: unknown): value is ObjectValue =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const number = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;
const integer = (value: unknown): value is number => number(value) && Number.isInteger(value);
const text = (value: unknown): value is string => typeof value === "string";
const nonempty = (value: unknown): value is string => text(value) && value.length > 0;
const optional = (value: unknown, test: (value: unknown) => boolean) => value === undefined || test(value);
const member = (value: unknown, choices: readonly unknown[]) => choices.includes(value);
const array = (value: unknown, test: (value: unknown) => boolean): value is unknown[] =>
  Array.isArray(value) && value.every(test);
const bldStepId = (value: unknown) => text(value) && /^(bld-[1-9]\d*|bld-error)$/.test(value);
const color = (value: unknown) => member(value, ["white", "yellow"]);
const cubeColor = (value: unknown): value is CubeColor => member(value, CUBE_COLORS);

function rouxColors(value: unknown): boolean {
  if (!object(value)) return false;
  const { bottom, firstBlockSide } = value;
  return cubeColor(bottom) && optional(firstBlockSide, (side) =>
    cubeColor(side) && side !== bottom && side !== oppositeColor(bottom),
  );
}

function algorithm(value: unknown): value is string {
  if (!text(value)) return false;
  try {
    value.trim().split(/\s+/).filter(Boolean).forEach(normalizeMove);
    return true;
  } catch {
    return false;
  }
}

function sameValue(left: unknown, right: unknown): boolean {
  if (object(left) && object(right)) {
    const keys = Object.keys(left);
    return keys.length === Object.keys(right).length &&
      keys.every((key) => sameValue(left[key], right[key]));
  }
  return left === right;
}

function settings(value: unknown): boolean {
  if (!object(value) || !member(value.version, [2, 3])) return false;
  const normalized = normalizeBldSettings(value);
  if (value.version === 2) {
    const { edgeFloatingPosition: _edge, cornerFloatingPosition: _corner, ...legacy } = normalized;
    return sameValue(value, { ...legacy, version: 2 });
  }
  return sameValue(value, normalized);
}

function unit(value: unknown, stepIds: Set<unknown>): boolean {
  return object(value) && nonempty(value.id) && text(value.label) &&
    member(value.kind, ["edge-cycle", "corner-cycle", "parity"]) &&
    member(value.source, ["player", "inferred"]) &&
    array(value.edgeTargets, (target) => member(target, EDGE_BUFFER_STICKERS)) &&
    array(value.cornerTargets, (target) => member(target, CORNER_BUFFER_STICKERS)) &&
    (value.kind !== "edge-cycle" || value.cornerTargets.length === 0) &&
    (value.kind !== "corner-cycle" || value.edgeTargets.length === 0) &&
    optional(value.stepId, (id) => bldStepId(id) && stepIds.has(id));
}

function card(value: unknown): boolean {
  if (!object(value) || !text(value.itemKey) || !text(value.displayCode) ||
    typeof value.hasMaterial !== "boolean" || value.id !== `${value.itemType}:${value.itemKey}`) return false;
  return cardKey(value.itemType, value.itemKey);
}

function cardKey(itemType: unknown, itemKey: string): boolean {
  if (itemType === "mnemonic") return /^[A-Z]{2}$/.test(itemKey);
  if (itemType !== "formula") return false;
  const [type, ...targets] = itemKey.split("|");
  const stickers = type === "edge" ? EDGE_BUFFER_STICKERS : type === "corner" ? CORNER_BUFFER_STICKERS : [];
  return targets.length === 3 && targets.every((target) => member(target, stickers));
}

function cardId(value: unknown): boolean {
  if (!text(value)) return false;
  const parts = value.split(":");
  return parts.length === 2 && cardKey(parts[0], parts[1]);
}

function uniqueIds(values: unknown[]): boolean {
  return new Set(values.map((value) => (value as ObjectValue).id)).size === values.length;
}

function bld(value: unknown, moveCount: number, stepIds: Set<unknown>): boolean {
  if (!object(value) || value.version !== 3 || !settings(value.settings) ||
    !member(value.scrambleFilter, ["none", "edges-solved", "corners-solved", "manual"]) ||
    !object(value.progress)) return false;
  const progress = value.progress;
  const validUnits = (values: unknown) => array(values, (item) => unit(item, stepIds)) && uniqueIds(values);
  if (progress.version !== 1 || !validUnits(progress.units) ||
    !optional(progress.mnemonicUnits, validUnits) ||
    !Number.isInteger(progress.trustedThroughMoveIndex) ||
    (progress.trustedThroughMoveIndex as number) < -1 ||
    (progress.trustedThroughMoveIndex as number) >= moveCount ||
    !optional(progress.errorStepId, (id) => id === "bld-error" && stepIds.has(id)) ||
    !optional(value.trainingCards, (cards) => array(cards, card) && uniqueIds(cards))) return false;
  if (value.knowledgeFeedback !== undefined) {
    const feedback = value.knowledgeFeedback;
    if (!object(feedback) || !number(feedback.settledAt) ||
      !array(feedback.issues, (issue) => object(issue) && cardId(issue.cardId) &&
        member(issue.feedback, ["hesitated", "forgotten"]))) return false;
  }
  return true;
}

/** Validate the persisted replay shape before any import writes. */
export function isValidSolveRecord(value: unknown): value is SolveRecord {
  if (!object(value) || !nonempty(value.id) || !member(value.method, ["cfop", "roux", "bld"]) ||
    !optional(value.group, (group) => member(group, [1, 2, 3, 4, 5])) ||
    !optional(value.outcome, (outcome) => member(outcome, ["completed", "dnf"])) ||
    value.analysisVersion !== 2 || value.timingEstimateVersion !== 1 ||
    !algorithm(value.scramble) || !algorithm(value.solutionAlg) ||
    !["inspectionMs", "durationMs", "pauseDurationMs", "pauseThresholdMs", "totalInspectMs", "totalExecuteMs", "totalSessionMs"]
      .every((key) => number(value[key])) || !optional(value.resultTimeMs, number) ||
    !text(value.completedAt) || !Number.isFinite(Date.parse(value.completedAt)) ||
    !array(value.diagnostics, text) || !object(value.input)) return false;
  const input = value.input;
  if (!member(input.mode, ["keyboard", "bluetooth"]) || !member(input.source, ["keyboard", "bluetooth"]) ||
    !member(input.timingSource, ["host", "device-clock-fitted"]) || !integer(input.droppedPacketCount) ||
    !optional(input.deviceModel, (model) => model === "Moyu WeiLong V10 AI") ||
    !optional(input.protocol, (protocol) => protocol === "moyu-ai-v10")) return false;
  const moves = value.moves;
  if (!Array.isArray(moves) || !moves.every((move, index) => object(move) &&
    move.index === index && text(move.move) && /^\S+$/.test(move.move) && algorithm(move.move) &&
    number(move.tMs) && move.tMs <= (value.durationMs as number) &&
    (index === 0 || move.tMs >= moves[index - 1].tMs) &&
    optional(move.hostReceivedAtMs, number) && optional(move.sourceTimestampMs, number) &&
    optional(move.sequence, integer) && optional(move.source, (source) =>
      member(source, ["keyboard", "debug-button", "bluetooth", "bluetooth-simulator"])))) return false;
  const moveCount = moves.length;
  if (!optional(value.initialRotations, (rotations) =>
    array(rotations, (move) => text(move) && isCubeRotation(move)),
  )) return false;
  if (!optional(value.rotations, (rotations) =>
    Array.isArray(rotations) && rotations.every((rotation, index) =>
      object(rotation) && text(rotation.move) && isCubeRotation(rotation.move) &&
      integer(rotation.beforeMoveIndex) && rotation.beforeMoveIndex <= moveCount &&
      number(rotation.tMs) &&
      rotation.tMs >= (moves[rotation.beforeMoveIndex - 1]?.tMs ?? 0) &&
      rotation.tMs <= (moves[rotation.beforeMoveIndex]?.tMs ?? value.durationMs) &&
      (rotation.wideTurn === undefined || (
        rotation.wideTurn === true && rotation.beforeMoveIndex < moveCount &&
        rotation.tMs === moves[rotation.beforeMoveIndex].tMs &&
        wideTurnFromParts(rotation.move, moves[rotation.beforeMoveIndex].move) !== null &&
        rotations[index + 1]?.beforeMoveIndex !== rotation.beforeMoveIndex
      )) &&
      (index === 0 || (
        rotation.beforeMoveIndex >= rotations[index - 1].beforeMoveIndex &&
        rotation.tMs >= rotations[index - 1].tMs
      )),
    ),
  )) return false;
  const boundary = (index: unknown, start = false) => Number.isInteger(index) &&
    (index as number) >= (start ? 0 : -1) && (index as number) <= (start ? moveCount : moveCount - 1);
  const interval = (item: ObjectValue) => number(item.startMs) && number(item.endMs) &&
    item.startMs <= item.endMs && item.endMs <= (value.durationMs as number) && number(item.durationMs);
  const stepIds = value.method === "roux"
    ? [...ROUX_STEP_ORDER, "full-solve"]
    : ["cross", "f2l-1", "f2l-2", "f2l-3", "f2l-4", "oll", "pll", "full-solve"];
  const stepKinds = value.method === "bld"
    ? ["bld-edge-cycle", "bld-corner-cycle", "bld-parity", "bld-error"]
    : value.method === "cfop" ? ["cfop"] : [];
  if (!array(value.steps, (step) => object(step) && text(step.label) &&
    (value.method === "bld" ? bldStepId(step.id) : member(step.id, stepIds)) &&
    optional(step.kind, (kind) => member(kind, stepKinds)) &&
    boundary(step.startMoveIndex, true) && boundary(step.endMoveIndex) &&
    (step.endMoveIndex as number) >= (step.startMoveIndex as number) - 1 && interval(step) &&
    number(step.inspectMs) && number(step.executeMs) && integer(step.moveCount) &&
    step.moveCount === Math.max((step.endMoveIndex as number) - (step.startMoveIndex as number) + 1, 0) &&
    typeof step.skipped === "boolean" && optional(step.slotId, text) &&
    optional(step.completion, (completion) => member(completion, ["completed", "incomplete", "not-reached"])) &&
    optional(step.skippedReason, (reason) => member(reason, ["initial-state-complete", "same-move-completion", "dnf-not-reached"]))) ||
    !uniqueIds(value.steps) || !array(value.pauses, (pause) => object(pause) &&
      integer(pause.afterMoveIndex) && integer(pause.beforeMoveIndex) &&
      pause.afterMoveIndex < pause.beforeMoveIndex && pause.beforeMoveIndex < moveCount &&
      interval(pause) && number(pause.rawGapMs))) return false;
  if (!optional(value.detectedCfopCrossColor, color) ||
    !optional(value.cfopCandidateCrossColors, (colors) => array(colors, color) && colors.length > 0) ||
    !optional(value.cfopFrameId, nonempty)) return false;
  if (value.rouxColors !== undefined && (value.method !== "roux" || !rouxColors(value.rouxColors))) return false;
  return value.method === "bld"
    ? bld(value.bld, moveCount, new Set(value.steps.map((step) => (step as ObjectValue).id)))
    : value.bld === undefined;
}
