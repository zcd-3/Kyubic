import { puzzles } from "cubing/puzzles";
import { createBldCodeUnit } from "../bld/bldCodeUnits";
import {
  analyzeBldProgress,
  BLD_COMPLETED_UNRECOGNIZED_TAIL,
  BLD_INFERRED_CODE_FAILED,
} from "../bld/bldProgressAnalyzer";
import type {
  BldCodeUnit,
  BldProgressAnalysisResult,
  BldProgressAnalysisV1,
} from "../bld/bldProgressTypes";
import type { BldSettings } from "../bld/bldTypes";
import { parseBldProgressTrainingCards } from "../bld/bldTrainingCards";
import {
  settleBldKnowledgeCards,
  type BldKnowledgeCardV1,
  type BldKnowledgeIssue,
} from "../bld/bldMemory";
import type {
  SolveOutcome,
  SolvePause,
  SolveRecord,
  SolveStep,
  BldSolveRecord,
} from "../types/records";
import type { SolveSession } from "../types/session";
import type { SolveRepository } from "./SolveRepository";
import { analyzeSolveTiming } from "./timingAnalysis";

export function createBldSolveRecord(
  session: SolveSession,
  analysis: BldProgressAnalysisResult,
  outcome: SolveOutcome = "completed",
): SolveRecord {
  if (!session.bld) {
    throw new Error("盲拧记录缺少设置快照");
  }
  const durationMs =
    outcome === "dnf"
      ? session.durationMs
      : (session.solveMoves.at(-1)?.tMs ?? session.durationMs);
  const timing = analyzeSolveTiming(session.solveMoves);
  const progress = createPersistedProgress(
    analysis.progress,
    session.bld.settings,
  );
  const trainingMaterial = session.bld.trainingMaterial ??
    trainingMaterialFromCards(session.bld.trainingCards);
  const steps = createBldSteps(
    analysis,
    timing.pauses,
    progress.units,
  );
  const totalInspectMs = steps.reduce(
    (total, step) => total + step.inspectMs,
    0,
  );
  const totalExecuteMs = steps.reduce(
    (total, step) => total + step.executeMs,
    0,
  );
  return {
    id: crypto.randomUUID(),
    method: "bld",
    outcome,
    analysisVersion: 2,
    input: {
      mode: session.inputMode,
      source:
        session.inputMode === "bluetooth" ? "bluetooth" : "keyboard",
      deviceModel:
        session.connectedDevice?.protocol === "moyu-ai-v10"
          ? "Moyu WeiLong V10 AI"
          : undefined,
      protocol: session.connectedDevice?.protocol,
      timingSource: session.solveMoves.some(
        (move) => move.sourceTimestampMs !== undefined,
      )
        ? "device-clock-fitted"
        : "host",
      droppedPacketCount: session.droppedPacketCount,
    },
    scramble: session.scramble,
    solutionAlg: session.solveMoves.map((item) => item.move).join(" "),
    inspectionMs: session.inspectionMs,
    resultTimeMs: session.inspectionMs + durationMs,
    durationMs,
    pauseDurationMs: timing.pauseDurationMs,
    pauseThresholdMs: timing.pauseThresholdMs,
    totalInspectMs,
    totalExecuteMs,
    totalSessionMs: durationMs,
    timingEstimateVersion: 1,
    pauses: timing.pauses,
    moves: session.solveMoves.map((move) => ({ ...move })),
    steps,
    bld: {
      version: 3,
      settings: structuredClone(session.bld.settings),
      scrambleFilter: session.bld.scrambleFilter,
      progress,
      trainingCards: parseBldProgressTrainingCards(
        progress.units,
        progress.mnemonicUnits ?? [],
        session.bld.settings,
        new Set(trainingMaterial.filledFormulaKeys),
        new Set(trainingMaterial.filledMnemonicCodes),
      ),
    },
    diagnostics: [
      ...session.inputDiagnostics,
      ...analysis.diagnostics,
    ],
    completedAt: new Date().toISOString(),
  };
}

export async function saveBldKnowledgeFeedback({
  record,
  currentCards,
  issues,
  saveCards,
  saveRecord,
  settledAt = Date.now(),
}: {
  record: BldSolveRecord;
  currentCards: readonly BldKnowledgeCardV1[];
  issues: readonly BldKnowledgeIssue[];
  saveCards(cards: readonly BldKnowledgeCardV1[]): Promise<void>;
  saveRecord(record: BldSolveRecord): Promise<void>;
  settledAt?: number;
}): Promise<{
  cards: BldKnowledgeCardV1[];
  record: BldSolveRecord;
}> {
  if (record.bld.knowledgeFeedback) {
    return { cards: [...currentCards], record };
  }
  const cards = settleBldKnowledgeCards(
    currentCards,
    (record.bld.trainingCards ?? []).map((card) => card.id),
    record.outcome ?? "completed",
    issues,
    settledAt,
  );
  const updated: BldSolveRecord = {
    ...record,
    bld: {
      ...record.bld,
      knowledgeFeedback: {
        settledAt,
        issues: issues.map((issue) => ({ ...issue })),
      },
    },
  };
  await saveCards(cards);
  await saveRecord(updated);
  return { cards, record: updated };
}

async function reanalyzeBldSolveRecord(
  record: BldSolveRecord,
): Promise<BldSolveRecord> {
  const kpuzzle = await puzzles["3x3x3"].kpuzzle();
  const solvedState = kpuzzle.defaultPattern();
  const moves = movesFromSolution(record);
  const timing = analyzeSolveTiming(moves);
  const analysis = analyzeBldProgress({
    initialState: solvedState.applyAlg(record.scramble),
    solvedState,
    moves,
    durationMs: record.durationMs,
    outcome: record.outcome ?? "completed",
    settings: record.bld.settings,
  });
  const progress = createPersistedProgress(
    analysis.progress,
    record.bld.settings,
  );
  const trainingMaterial = trainingMaterialFromCards(
    record.bld.trainingCards ?? [],
  );
  const steps = createBldSteps(analysis, timing.pauses, progress.units);
  const totalInspectMs = steps.reduce(
    (total, step) => total + step.inspectMs,
    0,
  );
  const totalExecuteMs = steps.reduce(
    (total, step) => total + step.executeMs,
    0,
  );
  const staleAnalysisDiagnostics = new Set([
    BLD_COMPLETED_UNRECOGNIZED_TAIL,
    BLD_INFERRED_CODE_FAILED,
  ]);

  return {
    ...record,
    moves,
    steps,
    pauses: timing.pauses,
    pauseDurationMs: timing.pauseDurationMs,
    pauseThresholdMs: timing.pauseThresholdMs,
    totalInspectMs,
    totalExecuteMs,
    totalSessionMs: record.durationMs,
    bld: {
      ...record.bld,
      progress,
      trainingCards: parseBldProgressTrainingCards(
        progress.units,
        progress.mnemonicUnits ?? [],
        record.bld.settings,
        new Set(trainingMaterial.filledFormulaKeys),
        new Set(trainingMaterial.filledMnemonicCodes),
      ),
    },
    diagnostics: [
      ...record.diagnostics.filter(
        (diagnostic) => !staleAnalysisDiagnostics.has(diagnostic),
      ),
      ...analysis.diagnostics,
    ],
  };
}

function movesFromSolution(record: BldSolveRecord): SolveSession["solveMoves"] {
  const moves = record.solutionAlg.trim().split(/\s+/).filter(Boolean);
  const canReuseTiming = moves.length === record.moves.length;
  return moves.map((move, index) => ({
    ...(canReuseTiming ? record.moves[index] : undefined),
    index,
    move,
    tMs: canReuseTiming
      ? record.moves[index].tMs
      : moves.length === 1
        ? record.durationMs
        : Math.round(record.durationMs * index / (moves.length - 1)),
  }));
}

export async function reanalyzeAndSaveBldSolveRecord(
  record: BldSolveRecord,
  repository: SolveRepository,
): Promise<BldSolveRecord> {
  const refreshed = await reanalyzeBldSolveRecord(record);
  await repository.save(refreshed);
  return refreshed;
}

function createPersistedProgress(
  progress: BldProgressAnalysisV1,
  settings: BldSettings,
): BldProgressAnalysisV1 {
  const edgeByLetter = targetStickersByLetter(
    settings.letters.edges,
    settings.edgeBuffer,
  );
  const cornerByLetter = targetStickersByLetter(
    settings.letters.corners,
    settings.cornerBuffer,
  );
  return {
    ...structuredClone(progress),
    units: progress.units.map((unit) => persistCodeUnit(
      unit,
      edgeByLetter,
      cornerByLetter,
    )),
    mnemonicUnits: progress.mnemonicUnits?.map((unit) => persistCodeUnit(
      unit,
      edgeByLetter,
      cornerByLetter,
    )),
  };
}

function persistCodeUnit(
  unit: BldCodeUnit,
  edgeByLetter: ReadonlyMap<string, string>,
  cornerByLetter: ReadonlyMap<string, string>,
): BldCodeUnit {
  return createBldCodeUnit({
    id: unit.id,
    kind: unit.kind,
    edgeTargets: toStickerTargets(unit.edgeTargets, edgeByLetter),
    cornerTargets: toStickerTargets(unit.cornerTargets, cornerByLetter),
    source: unit.source,
    stepId: unit.stepId,
  });
}

function trainingMaterialFromCards(
  cards: readonly import("../bld/bldTrainingCards").BldTrainingCard[],
): { filledFormulaKeys: string[]; filledMnemonicCodes: string[] } {
  return {
    filledFormulaKeys: cards
      .filter((card) => card.itemType === "formula" && card.hasMaterial)
      .map((card) => card.itemKey),
    filledMnemonicCodes: cards
      .filter((card) => card.itemType === "mnemonic" && card.hasMaterial)
      .map((card) => card.itemKey),
  };
}

function targetStickersByLetter(
  letters: Readonly<Record<string, string>>,
  buffer: string,
): ReadonlyMap<string, string> {
  const bufferPiece = [...buffer].sort().join("");
  return new Map(
    Object.entries(letters)
      .filter(
        ([sticker]) => [...sticker].sort().join("") !== bufferPiece,
      )
      .map(([sticker, letter]) => [letter, sticker]),
  );
}

function toStickerTargets(
  targets: readonly string[],
  stickersByLetter: ReadonlyMap<string, string>,
): string[] {
  return targets.map((target) => {
    const sticker = stickersByLetter.get(target);
    if (!sticker) {
      throw new Error(`盲拧编码无法还原位置：${target}`);
    }
    return sticker;
  });
}

function createBldSteps(
  analysis: BldProgressAnalysisResult,
  pauses: readonly SolvePause[],
  units: readonly BldCodeUnit[],
): SolveStep[] {
  const labels = new Map(
    units.flatMap((unit) =>
      unit.stepId ? [[unit.stepId, unit.label] as const] : [],
    ),
  );
  const steps = analysis.detectedSteps.map<SolveStep>((detected) => {
    const durationMs = Math.max(detected.endMs - detected.startMs, 0);
    return {
      id: detected.id,
      kind: detected.kind,
      label: labels.get(detected.id) ?? detected.label,
      startMoveIndex: detected.startMoveIndex,
      endMoveIndex: detected.endMoveIndex,
      startMs: detected.startMs,
      endMs: detected.endMs,
      durationMs,
      inspectMs: 0,
      executeMs: durationMs,
      moveCount: Math.max(
        detected.endMoveIndex - detected.startMoveIndex + 1,
        0,
      ),
      skipped: false,
      completion:
        detected.kind === "bld-error" ? "incomplete" : "completed",
    };
  });

  for (const pause of pauses) {
    const owner = findPauseOwner(steps, pause);
    if (!owner) {
      continue;
    }
    owner.inspectMs += pause.durationMs;
    owner.executeMs = Math.max(
      owner.durationMs - owner.inspectMs,
      0,
    );
  }
  return steps;
}

function findPauseOwner(
  steps: readonly SolveStep[],
  pause: SolvePause,
): SolveStep | undefined {
  return steps.find(
    (step) =>
      pause.beforeMoveIndex >= step.startMoveIndex &&
      pause.beforeMoveIndex <= step.endMoveIndex,
  );
}
