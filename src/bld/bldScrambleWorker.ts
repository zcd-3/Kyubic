/// <reference lib="webworker" />

import { puzzles } from "cubing/puzzles";
import { experimentalSolve3x3x3IgnoringCenters } from "cubing/search";
import {
  createConstrainedBldState,
  createExactBldState,
  createUnrestrictedBldState,
} from "./bldConstrainedState";
import { encodeBldState } from "./bldEncoder";
import {
  createMnemonicPracticeState,
  isUnrestrictedBldMnemonicPractice,
  matchesBldMnemonicStarts,
  normalizeBldMnemonicPractice,
} from "./bldMnemonicPractice";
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
  getBldCodeLength,
  isRestrictedBldCodeLength,
} from "./bldTypes";

export function getBldGenerationStrategy(
  codeLengthLimit: BldGeneratorRequest["codeLengthLimit"],
  recommendation: BldGeneratorRequest["recommendation"],
): {
  candidateCount: number;
  constrained: boolean;
} {
  return {
    candidateCount: recommendation && (
        recommendation.formulaEnabled || recommendation.mnemonicEnabled
      )
      ? BLD_ADAPTIVE_MVP.candidateCount
      : 1,
    constrained: isRestrictedBldCodeLength(codeLengthLimit),
  };
}

export async function generateBldScramble(
  request: BldGeneratorRequest,
): Promise<BldGeneratorResponse> {
  const mnemonicPractice = normalizeBldMnemonicPractice(request.mnemonicPractice);
  if (request.mnemonicPractice && !mnemonicPractice) {
    throw new Error("棱、角至少各选择一个有效首字母");
  }
  const kpuzzle = await puzzles["3x3x3"].kpuzzle();
  const recommendation = request.recommendation;
  const strategy = getBldGenerationStrategy(
    request.codeLengthLimit,
    recommendation,
  );
  const candidateTarget = strategy.candidateCount;

  const candidates = Array.from(
    { length: candidateTarget },
    () => {
      const state = mnemonicPractice
        ? isUnrestrictedBldMnemonicPractice(
            request.filter,
            request.settings,
            mnemonicPractice,
          )
          ? createExactBldState(
              kpuzzle,
              request.filter,
              request.settings,
              request.codeLengthLimit,
            )
          : createMnemonicPracticeState(
              kpuzzle,
              request.filter,
              request.settings,
              request.codeLengthLimit,
              mnemonicPractice,
            )
        : strategy.constrained
          ? createConstrainedBldState(
              kpuzzle,
              request.filter,
              request.settings,
              request.codeLengthLimit,
            )
          : createUnrestrictedBldState(kpuzzle, request.filter, Math.random);
      const code = encodeBldState(state, request.settings);
      if (mnemonicPractice && (
        !matchesBldMnemonicStarts(code, mnemonicPractice) ||
        getBldCodeLength(code) !== request.codeLengthLimit
      )) {
        throw new Error("联想词专项练习生成校验失败");
      }
      return {
        state,
        code,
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

if (typeof self !== "undefined") {
  const workerScope = self as unknown as DedicatedWorkerGlobalScope;
  workerScope.addEventListener(
    "message",
    (event: MessageEvent<BldGeneratorRequest>) => {
      void generateBldScramble(event.data)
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
