/// <reference lib="webworker" />

import cubeSolver from "cube-solver";
import { puzzles } from "cubing/puzzles";
import { experimentalSolve3x3x3IgnoringCenters } from "cubing/search";
import { createConstrainedBldState } from "./bldConstrainedState";
import { encodeBldState } from "./bldEncoder";
import {
  areBldCornersSolved,
  areBldEdgesSolved,
} from "./bldState";
import type {
  BldGeneratorRequest,
  BldGeneratorResponse,
} from "./bldGeneratorMessages";
import {
  scoreBldRecommendation,
  selectWeightedCandidate,
} from "./bldRecommendation";
import {
  isRestrictedBldCodeLength,
  type GeneratedBldScramble,
} from "./bldTypes";

const workerScope = self as unknown as DedicatedWorkerGlobalScope;
const MAX_ATTEMPTS = 1000;
const RECOMMENDATION_CANDIDATES = 24;

async function generate(
  request: BldGeneratorRequest,
): Promise<BldGeneratorResponse> {
  const kpuzzle = await puzzles["3x3x3"].kpuzzle();
  const recommendation = request.recommendation;
  const candidateTarget = recommendation ? RECOMMENDATION_CANDIDATES : 1;

  if (isRestrictedBldCodeLength(request.codeLengthLimit)) {
    const candidates = Array.from(
      { length: candidateTarget },
      () => {
        const state = createConstrainedBldState(
          kpuzzle,
          request.filter,
          request.settings,
          request.codeLengthLimit,
        );
        return {
          state,
          code: encodeBldState(state, request.settings),
        };
      },
    );
    const selectedIndex = recommendation
      ? selectWeightedCandidate(
          candidates.map((candidate) =>
            scoreBldRecommendation(
              candidate.code,
              request.settings,
              recommendation,
            )
          ),
        )
      : 0;
    const selected = candidates[selectedIndex];
    const solution = await experimentalSolve3x3x3IgnoringCenters(
      selected.state,
    );
    return {
      jobId: request.jobId,
      ok: true,
      result: {
        scramble: solution
          .invert()
          .experimentalSimplify({
            cancel: { puzzleSpecificModWrap: "canonical-centered" },
            puzzleLoader: puzzles["3x3x3"],
          })
          .toString()
          .trim(),
        filter: request.filter,
        code: selected.code,
        attemptCount: 1,
      },
    };
  }

  const scrambler =
    request.filter === "edges-solved"
      ? "corners"
      : request.filter === "corners-solved"
        ? "edges"
        : "3x3";
  const candidates: GeneratedBldScramble[] = [];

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
    const code = encodeBldState(state, request.settings);
    candidates.push({
      scramble,
      filter: request.filter,
      code,
      attemptCount,
    });
    if (candidates.length === candidateTarget) {
      const selectedIndex = recommendation
        ? selectWeightedCandidate(
            candidates.map((candidate) =>
              scoreBldRecommendation(
                candidate.code,
                request.settings,
                recommendation,
              )
            ),
          )
        : 0;
      return {
        jobId: request.jobId,
        ok: true,
        result: candidates[selectedIndex],
      };
    }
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
