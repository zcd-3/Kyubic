/// <reference lib="webworker" />

import cubeSolver from "cube-solver";
import { puzzles } from "cubing/puzzles";
import {
  CFOP_FRAMES,
  YELLOW_CROSS_FRAME,
} from "../cfop/cfopFrame";
import { inspectCfopState } from "../cfop/cfopStateInspector";
import type { CfopCrossColor } from "../types/records";
import type {
  AnalysisCandidate,
  AnalysisKind,
  SolverRequest,
  SolverResponse,
} from "./analysisTypes";
import {
  countHtmMoves,
  orientScrambleForCrossColor,
  viewerSetupAlg,
  viewerSlotIdForCrossColor,
  XCROSS_TARGETS,
} from "./cubeSolverOrientationAdapter";

const initialized = new Set<AnalysisKind>();
const workerScope = self as unknown as DedicatedWorkerGlobalScope;

function solveOne(
  scramble: string,
  kind: AnalysisKind,
): string {
  const result = cubeSolver.solve(scramble, kind);
  if (typeof result !== "string") {
    throw new Error("求解器没有返回有效公式");
  }
  return result.trim().replace(/\s+/g, " ");
}

async function validateCandidate(
  orientedScramble: string,
  solutionAlg: string,
  kind: AnalysisKind,
  slotId?: AnalysisCandidate["slotId"],
): Promise<void> {
  const kpuzzle = await puzzles["3x3x3"].kpuzzle();
  const pattern = kpuzzle
    .defaultPattern()
    .applyAlg(`${orientedScramble} ${solutionAlg}`.trim());
  const snapshot = inspectCfopState(pattern, YELLOW_CROSS_FRAME);
  if (!snapshot.crossComplete) {
    throw new Error("求解器返回的公式没有完成 Cross");
  }
  if (
    kind === "xcross" &&
    (!slotId || !snapshot.solvedF2LSlots.includes(slotId))
  ) {
    throw new Error("求解器返回的公式没有完成目标 XCross");
  }
}

async function createCandidate(
  scramble: string,
  color: CfopCrossColor,
  kind: AnalysisKind,
  prefix = "",
  slotId?: AnalysisCandidate["slotId"],
): Promise<AnalysisCandidate> {
  const orientedScramble = orientScrambleForCrossColor(scramble, color);
  const solutionAlg = solveOne(
    `${prefix}${orientedScramble}`.trim(),
    kind,
  );
  await validateCandidate(
    orientedScramble,
    solutionAlg,
    kind,
    slotId,
  );
  const setupAlg = viewerSetupAlg(orientedScramble, color);
  const viewerSlotId = slotId
    ? viewerSlotIdForCrossColor(slotId, color)
    : undefined;
  if (kind === "xcross" && viewerSlotId) {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const viewerPattern = kpuzzle
      .defaultPattern()
      .applyAlg(`${setupAlg} ${solutionAlg}`.trim());
    const viewerSnapshot = inspectCfopState(
      viewerPattern,
      CFOP_FRAMES[color],
    );
    if (!viewerSnapshot.solvedF2LSlots.includes(viewerSlotId)) {
      throw new Error("求解器返回的公式没有完成显示的 XCross 槽位");
    }
  }
  return {
    id: [kind, color, slotId ?? "cross"].join("-"),
    kind,
    crossColor: color,
    slotId: viewerSlotId,
    setupAlg,
    solutionAlg,
    moveCount: countHtmMoves(solutionAlg),
  };
}

async function analyze(request: SolverRequest): Promise<AnalysisCandidate[]> {
  if (!initialized.has(request.kind)) {
    cubeSolver.initialize(request.kind);
    initialized.add(request.kind);
  }

  const candidates: AnalysisCandidate[] = [];
  for (const color of request.colors) {
    if (request.kind === "cross") {
      candidates.push(
        await createCandidate(request.scramble, color, "cross"),
      );
      continue;
    }
    for (const target of XCROSS_TARGETS) {
      candidates.push(
        await createCandidate(
          request.scramble,
          color,
          "xcross",
          target.prefix,
          target.slotId,
        ),
      );
    }
  }

  const unique = new Map<string, AnalysisCandidate>();
  for (const candidate of candidates) {
    const key = [
      candidate.crossColor,
      candidate.slotId ?? "",
      candidate.solutionAlg,
    ].join("|");
    unique.set(key, candidate);
  }
  return [...unique.values()].sort(
    (left, right) =>
      left.moveCount - right.moveCount ||
      request.colors.indexOf(left.crossColor) -
        request.colors.indexOf(right.crossColor) ||
      left.id.localeCompare(right.id),
  );
}

workerScope.addEventListener(
  "message",
  (event: MessageEvent<SolverRequest>) => {
    const request = event.data;
    void analyze(request)
      .then((candidates) => {
        const response: SolverResponse = {
          jobId: request.jobId,
          ok: true,
          candidates,
        };
        workerScope.postMessage(response);
      })
      .catch((error: unknown) => {
        const response: SolverResponse = {
          jobId: request.jobId,
          ok: false,
          message:
            error instanceof Error ? error.message : "最佳解分析失败",
        };
        workerScope.postMessage(response);
      });
  },
);
