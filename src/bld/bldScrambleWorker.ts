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
  getBldRecommendationTrainingCards,
  scoreBldRecommendation,
  selectTopBldCandidate,
} from "./bldRecommendation";
import { BLD_ADAPTIVE_MVP } from "./bldMemory";
import {
  isRestrictedBldCodeLength,
  type GeneratedBldScramble,
} from "./bldTypes";

const MAX_ATTEMPTS = 1000;

export function getBldGenerationStrategy(
  filter: BldGeneratorRequest["filter"],
  codeLengthLimit: BldGeneratorRequest["codeLengthLimit"],
  recommendation: BldGeneratorRequest["recommendation"],
): {
  candidateCount: number;
  constrained: boolean;
  scrambler: "3x3" | "corners" | "edges";
} {
  return {
    candidateCount: recommendation && (
        recommendation.formulaEnabled || recommendation.mnemonicEnabled
      )
      ? BLD_ADAPTIVE_MVP.candidateCount
      : 1,
    constrained: isRestrictedBldCodeLength(codeLengthLimit),
    scrambler: filter === "edges-solved"
      ? "corners"
      : filter === "corners-solved"
        ? "edges"
        : "3x3",
  };
}

async function generate(
  request: BldGeneratorRequest,
): Promise<BldGeneratorResponse> {
  const kpuzzle = await puzzles["3x3x3"].kpuzzle();
  const recommendation = request.recommendation;
  const strategy = getBldGenerationStrategy(
    request.filter,
    request.codeLengthLimit,
    recommendation,
  );
  const candidateTarget = strategy.candidateCount;

  if (strategy.constrained) {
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
    const selectedIndex = recommendation && candidateTarget > 1
      ? selectTopBldCandidate(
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
        trainingCards: getBldRecommendationTrainingCards(
          selected.code,
          request.settings,
          request.training,
        ),
      },
    };
  }

  const candidates: Omit<GeneratedBldScramble, "trainingCards">[] = [];

  for (let attemptCount = 1; attemptCount <= MAX_ATTEMPTS; attemptCount += 1) {
    const scramble = cubeSolver.scramble(strategy.scrambler).trim();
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
      const selectedIndex = recommendation && candidateTarget > 1
        ? selectTopBldCandidate(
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
      return {
        jobId: request.jobId,
        ok: true,
        result: {
          ...selected,
          trainingCards: getBldRecommendationTrainingCards(
            selected.code,
            request.settings,
            request.training,
          ),
        },
      };
    }
  }
  return {
    jobId: request.jobId,
    ok: false,
    message: "盲拧打乱生成超过最大尝试次数",
  };
}

if (typeof self !== "undefined") {
  const workerScope = self as unknown as DedicatedWorkerGlobalScope;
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
}
