import { describe, expect, it } from "vitest";
import { puzzles } from "cubing/puzzles";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import {
  createConstrainedBldState,
  createExactBldState,
  createUnrestrictedBldState,
} from "./bldConstrainedState";
import { encodeBldState } from "./bldEncoder";
import {
  areBldCornersSolved,
  areBldEdgesSolved,
} from "./bldState";
import {
  BLD_CODE_LENGTH_LIMITS,
  getBldCodeLength,
  isRestrictedBldCodeLength,
  type BldScrambleFilter,
} from "./bldTypes";

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function permutationParity(pieces: readonly number[]): number {
  let inversions = 0;
  for (let left = 0; left < pieces.length; left += 1) {
    for (let right = left + 1; right < pieces.length; right += 1) {
      if (pieces[left] > pieces[right]) {
        inversions += 1;
      }
    }
  }
  return inversions & 1;
}

describe("constrained BLD state generation", () => {
  it("only treats limits below the theoretical maximum as restricted", () => {
    expect(isRestrictedBldCodeLength(1)).toBe(true);
    expect(isRestrictedBldCodeLength(12)).toBe(true);
    expect(isRestrictedBldCodeLength(13)).toBe(false);
  });

  it("constructs legal states inside every selectable code limit", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const filters: BldScrambleFilter[] = [
      "none",
      "edges-solved",
      "corners-solved",
    ];
    const random = seededRandom(0x4b595542);

    for (const filter of filters) {
      for (const limit of BLD_CODE_LENGTH_LIMITS) {
        const state = isRestrictedBldCodeLength(limit)
          ? createConstrainedBldState(
              kpuzzle,
              filter,
              DEFAULT_BLD_SETTINGS,
              limit,
              random,
            )
          : createUnrestrictedBldState(kpuzzle, filter, random);
        const codeLength = getBldCodeLength(
          encodeBldState(state, DEFAULT_BLD_SETTINGS),
        );
        const edges = state.patternData.EDGES;
        const corners = state.patternData.CORNERS;

        expect(codeLength).toBeGreaterThan(0);
        expect(codeLength).toBeLessThanOrEqual(limit);
        expect(permutationParity(edges.pieces)).toBe(
          permutationParity(corners.pieces),
        );
        expect(
          edges.orientation.reduce((sum, value) => sum + value, 0) % 2,
        ).toBe(0);
        expect(
          corners.orientation.reduce((sum, value) => sum + value, 0) % 3,
        ).toBe(0);
        if (filter === "edges-solved") {
          expect(areBldEdgesSolved(state)).toBe(true);
        }
        if (filter === "corners-solved") {
          expect(areBldCornersSolved(state)).toBe(true);
        }
      }
    }
  });

  it("constructs every selectable exact code length", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const random = seededRandom(0x45584143);

    for (const length of BLD_CODE_LENGTH_LIMITS) {
      const state = createExactBldState(
        kpuzzle,
        "none",
        DEFAULT_BLD_SETTINGS,
        length,
        random,
      );
      expect(getBldCodeLength(encodeBldState(state, DEFAULT_BLD_SETTINGS)))
        .toBe(length);
    }
  });

  it("includes oriented home-position pieces when unrestricted", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const random = seededRandom(0x554e4c49);
    const states = Array.from(
      { length: 16 },
      () => createUnrestrictedBldState(kpuzzle, "none", random),
    );

    expect(states.some((state) =>
      [state.patternData.EDGES, state.patternData.CORNERS].some((orbit) =>
        orbit.pieces.some(
          (piece, position) =>
            piece === position && orbit.orientation[position] !== 0,
        )
      )
    )).toBe(true);
  });

  it("uses the player's directed buffer stickers", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const settings = {
      ...DEFAULT_BLD_SETTINGS,
      edgeBuffer: "FU" as const,
      cornerBuffer: "FRU" as const,
    };
    const state = createConstrainedBldState(
      kpuzzle,
      "none",
      settings,
      1,
      seededRandom(7),
    );

    expect(getBldCodeLength(encodeBldState(state, settings))).toBe(1);
  });

  it("repeats the same filtered result for the same random source", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const expected = {
      none: {
        edges: ["FR", "RD", "LF", "UB", "DF", "RB", "DB", "LD", "DF"],
        corners: ["DRF", "BRD", "LDF"],
      },
      "edges-solved": {
        edges: [],
        corners: ["ULF", "RBU", "LUB", "RFD", "BRD", "LDF", "DLB", "ULF"],
      },
      "corners-solved": {
        edges: ["BR", "FR", "UR", "UB", "BD", "UL", "BL", "LD", "DF", "UL"],
        corners: [],
      },
    } as const;

    for (const filter of [
      "none",
      "edges-solved",
      "corners-solved",
    ] as const) {
      const first = createConstrainedBldState(
        kpuzzle,
        filter,
        DEFAULT_BLD_SETTINGS,
        6,
        seededRandom(0x52414e44),
      );
      const repeated = createConstrainedBldState(
        kpuzzle,
        filter,
        DEFAULT_BLD_SETTINGS,
        6,
        seededRandom(0x52414e44),
      );
      const code = encodeBldState(first, DEFAULT_BLD_SETTINGS);

      expect(repeated.patternData).toEqual(first.patternData);
      expect({
        edges: code.edgeTargets,
        corners: code.cornerTargets,
      }).toEqual(expected[filter]);
      expect(getBldCodeLength(code)).toBeLessThanOrEqual(6);
    }
  });
});
