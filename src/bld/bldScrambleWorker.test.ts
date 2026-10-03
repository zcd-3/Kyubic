import { describe, expect, it, vi } from "vitest";
import { puzzles } from "cubing/puzzles";
import { experimentalSolve3x3x3IgnoringCenters } from "cubing/search";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import { generateBldScramble } from "./bldScrambleWorker";
import { encodeBldState } from "./bldEncoder";
import { getBldCodeLength } from "./bldTypes";
import { matchesBldMnemonicStarts } from "./bldMnemonicPractice";
import { getBldMnemonicPracticeLetters } from "./bldMnemonicPractice";
import { createBldRecommendationSnapshot } from "./bldRecommendation";

vi.mock("cubing/search", async (importOriginal) => {
  const actual = await importOriginal<typeof import("cubing/search")>();
  return { ...actual, experimentalSolve3x3x3IgnoringCenters: vi.fn(actual.experimentalSolve3x3x3IgnoringCenters) };
});

describe("BLD worker mnemonic filter", () => {
  it.each([1, 2, 6, 13] as const)("returns matching Random/Adaptive scrambles at exact length %i, solving once per request", async (length) => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const mnemonicPractice = getBldMnemonicPracticeLetters(DEFAULT_BLD_SETTINGS);
    for (const mode of ["random", "adaptive"] as const) {
      vi.mocked(experimentalSolve3x3x3IgnoringCenters).mockClear();
      const result = await generateBldScramble({
        jobId: 1, filter: "none", codeLengthLimit: length, settings: DEFAULT_BLD_SETTINGS,
        mnemonicPractice,
        recommendation: createBldRecommendationSnapshot(mode, [], [], []), training: null,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(result.message);
      const code = encodeBldState(kpuzzle.defaultPattern().applyAlg(result.result.scramble), DEFAULT_BLD_SETTINGS);
      expect(code).toEqual(result.result.code);
      expect(matchesBldMnemonicStarts(code, mnemonicPractice)).toBe(true);
      expect(getBldCodeLength(code)).toBe(length);
      expect(experimentalSolve3x3x3IgnoringCenters).toHaveBeenCalledTimes(1);
    }
  }, 15000);

  it.each(["edges-solved", "corners-solved"] as const)("keeps %s while constructing an exact specialty length", async (filter) => {
    const result = await generateBldScramble({
      jobId: 1,
      filter,
      codeLengthLimit: 1,
      settings: DEFAULT_BLD_SETTINGS,
      mnemonicPractice: { edges: ["G"], corners: ["A"] },
      recommendation: null,
      training: null,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(getBldCodeLength(result.result.code)).toBe(1);
    if (filter === "edges-solved") expect(result.result.code.edges).toEqual([]);
    if (filter === "corners-solved") expect(result.result.code.corners).toEqual([]);
  });

  it("constructs exact length 3 after removing one mnemonic head", async () => {
    const available = getBldMnemonicPracticeLetters(DEFAULT_BLD_SETTINGS);
    const mnemonicPractice = {
      edges: available.edges.filter((letter) => letter !== "G"),
      corners: available.corners,
    };

    for (const mode of ["random", "adaptive"] as const) {
      for (const filter of [
        "none",
        "edges-solved",
        "corners-solved",
      ] as const) {
        const result = await generateBldScramble({
          jobId: 1,
          filter,
          codeLengthLimit: 3,
          settings: DEFAULT_BLD_SETTINGS,
          mnemonicPractice,
          recommendation: createBldRecommendationSnapshot(
            mode,
            [],
            [],
            [],
          ),
          training: null,
        });
        expect(result.ok).toBe(true);
        if (!result.ok) throw new Error(result.message);
        expect(getBldCodeLength(result.result.code)).toBe(3);
        expect(matchesBldMnemonicStarts(
          result.result.code,
          mnemonicPractice,
        )).toBe(true);
      }
    }
  }, 15000);

  it.each([4, 5] as const)(
    "generates corner-only exact length %i after removing S",
    async (length) => {
      const available = getBldMnemonicPracticeLetters(DEFAULT_BLD_SETTINGS);
      const mnemonicPractice = {
        edges: available.edges,
        corners: available.corners.filter((letter) => letter !== "S"),
      };
      const result = await generateBldScramble({
        jobId: 1,
        filter: "edges-solved",
        codeLengthLimit: length,
        settings: DEFAULT_BLD_SETTINGS,
        mnemonicPractice,
        recommendation: createBldRecommendationSnapshot("adaptive", [], [], []),
        training: null,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(result.message);
      expect(result.result.code.edges).toEqual([]);
      expect(getBldCodeLength(result.result.code)).toBe(length);
      expect(matchesBldMnemonicStarts(result.result.code, mnemonicPractice)).toBe(true);
    },
    15000,
  );
});
