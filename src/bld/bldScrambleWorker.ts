/// <reference lib="webworker" />

import cubeSolver from "cube-solver";
import { puzzles } from "cubing/puzzles";
import { encodeBldState } from "./bldEncoder";
import {
  areBldCornersSolved,
  areBldEdgesSolved,
} from "./bldState";
import type {
  BldGeneratorRequest,
  BldGeneratorResponse,
} from "./bldGeneratorMessages";

const workerScope = self as unknown as DedicatedWorkerGlobalScope;
const MAX_ATTEMPTS = 1000;

async function generate(
  request: BldGeneratorRequest,
): Promise<BldGeneratorResponse> {
  const kpuzzle = await puzzles["3x3x3"].kpuzzle();
  const scrambler =
    request.filter === "edges-solved"
      ? "corners"
      : request.filter === "corners-solved"
        ? "edges"
        : "3x3";

  for (let attemptCount = 1; attemptCount <= MAX_ATTEMPTS; attemptCount += 1) {
    const scramble = cubeSolver.scramble(scrambler).trim();
    const state = kpuzzle.defaultPattern().applyAlg(scramble);
    const accepted =
      request.filter === "none" ||
      (
        request.filter === "edges-solved"
          ? areBldEdgesSolved(state)
          : areBldCornersSolved(state)
      );
    if (!accepted) {
      continue;
    }
    return {
      jobId: request.jobId,
      ok: true,
      result: {
        scramble,
        filter: request.filter,
        code: encodeBldState(state, request.settings),
        attemptCount,
      },
    };
  }
  return {
    jobId: request.jobId,
    ok: false,
    message: "盲拧打乱生成超过最大尝试次数",
  };
}

workerScope.addEventListener(
  "message",
  (event: MessageEvent<BldGeneratorRequest>) => {
    void generate(event.data)
      .then((response) => workerScope.postMessage(response))
      .catch((error: unknown) => {
        const response: BldGeneratorResponse = {
          jobId: event.data.jobId,
          ok: false,
          message:
            error instanceof Error ? error.message : "盲拧打乱生成失败",
        };
        workerScope.postMessage(response);
      });
  },
);
