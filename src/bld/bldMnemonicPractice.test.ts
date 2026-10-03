import { describe, expect, it } from "vitest";
import { puzzles } from "cubing/puzzles";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import { encodeBldState } from "./bldEncoder";
import {
  createMnemonicPracticeState,
  getBldMnemonicPracticeLetters,
  matchesBldMnemonicStarts,
} from "./bldMnemonicPractice";
import { getBldCodeLength } from "./bldTypes";
import { areBldCornersSolved, areBldEdgesSolved } from "./bldState";

describe("mnemonic practice generation", () => {
  it("uses the player's separate non-buffer letters", () => {
    const letters = getBldMnemonicPracticeLetters(DEFAULT_BLD_SETTINGS);
    expect(letters.edges).toHaveLength(22);
    expect(letters.corners).toHaveLength(21);
    expect(letters.edges).not.toContain("A");
    expect(letters.corners).toContain("A");
    const custom = structuredClone(DEFAULT_BLD_SETTINGS);
    custom.letters.edges.UR = "V";
    expect(getBldMnemonicPracticeLetters(custom).edges).toContain("V");
    expect(getBldMnemonicPracticeLetters(custom).edges).not.toContain("G");
  });

  it("checks complete pair heads independently and ignores single-letter tails", () => {
    const selection = { edges: ["G"], corners: ["A"] };
    expect(matchesBldMnemonicStarts({ edges: ["G", "X", "G", "Y", "A"], corners: ["A", "X", "G"] }, selection)).toBe(true);
    expect(matchesBldMnemonicStarts({ edges: ["G", "X", "A", "G"], corners: [] }, selection)).toBe(false);
    expect(matchesBldMnemonicStarts({ edges: [], corners: ["G", "A"] }, selection)).toBe(false);
    expect(matchesBldMnemonicStarts({ edges: ["A"], corners: ["G"] }, selection)).toBe(true);
  });

  it("constructs exact legal matching states with one selected letter, custom letters and directed buffers", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const custom = structuredClone(DEFAULT_BLD_SETTINGS);
    custom.edgeBuffer = "FU";
    custom.cornerBuffer = "FRU";
    custom.letters.edges.UR = "V";
    custom.letters.corners.URB = "U";
    const selection = { edges: ["V"], corners: ["U"] };
    let seed = 93284;
    const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const parity = (pieces: number[]) => pieces.reduce((sum, piece, index) =>
      sum + pieces.slice(index + 1).filter((other) => piece > other).length, 0) % 2;
    for (const filter of ["none", "edges-solved", "corners-solved"] as const) {
      const lengths = filter === "none" ? [1, 2, 3] as const : [1] as const;
      for (const length of lengths) {
        for (let i = 0; i < 30; i += 1) {
          const state = createMnemonicPracticeState(kpuzzle, filter, custom, length, selection, random);
          const code = encodeBldState(state, custom);
          expect(matchesBldMnemonicStarts(code, selection)).toBe(true);
          expect(getBldCodeLength(code)).toBe(length);
          const { EDGES: edges, CORNERS: corners } = state.patternData;
          expect(parity(edges.pieces)).toBe(parity(corners.pieces));
          expect(edges.orientation.reduce((sum, v) => sum + v, 0) % 2).toBe(0);
          expect(corners.orientation.reduce((sum, v) => sum + v, 0) % 3).toBe(0);
          if (filter === "edges-solved") expect(areBldEdgesSolved(state)).toBe(true);
          if (filter === "corners-solved") expect(areBldCornersSolved(state)).toBe(true);
        }
      }
    }
  });

  it("can construct multiple pairs with independently chosen starts", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const selection = { edges: ["G", "C", "E"], corners: ["A", "D", "G"] };
    const state = createMnemonicPracticeState(kpuzzle, "none", DEFAULT_BLD_SETTINGS, 6, selection, () => 0.99);
    const code = encodeBldState(state, DEFAULT_BLD_SETTINGS);
    expect(code.edges.length).toBeGreaterThan(2);
    expect(code.corners.length).toBeGreaterThan(2);
    expect(getBldCodeLength(code)).toBe(6);
    expect(matchesBldMnemonicStarts(code, selection)).toBe(true);
  });

  it("constructs exact length 3 after removing any one mnemonic head", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const available = getBldMnemonicPracticeLetters(DEFAULT_BLD_SETTINGS);

    for (const orbit of ["edges", "corners"] as const) {
      for (const removed of available[orbit]) {
        const selection = {
          edges: available.edges.filter((letter) =>
            orbit !== "edges" || letter !== removed
          ),
          corners: available.corners.filter((letter) =>
            orbit !== "corners" || letter !== removed
          ),
        };
        for (const filter of [
          "none",
          "edges-solved",
          "corners-solved",
        ] as const) {
          const state = createMnemonicPracticeState(
            kpuzzle,
            filter,
            DEFAULT_BLD_SETTINGS,
            3,
            selection,
          );
          const code = encodeBldState(state, DEFAULT_BLD_SETTINGS);
          expect(getBldCodeLength(code)).toBe(3);
          expect(matchesBldMnemonicStarts(code, selection)).toBe(true);
        }
      }
    }
  });

  it.each([
    { filter: "edges-solved" as const, orbit: "corners" as const, maximum: 5 },
    { filter: "corners-solved" as const, orbit: "edges" as const, maximum: 8 },
  ])(
    "constructs $orbit-only lengths through $maximum with one mnemonic head removed",
    async ({ filter, orbit, maximum }) => {
      const kpuzzle = await puzzles["3x3x3"].kpuzzle();
      const available = getBldMnemonicPracticeLetters(DEFAULT_BLD_SETTINGS);
      const selection = {
        edges: available.edges.filter((letter) => orbit !== "edges" || letter !== "S"),
        corners: available.corners.filter((letter) => orbit !== "corners" || letter !== "S"),
      };
      for (let length = 1; length <= maximum; length += 1) {
        const state = createMnemonicPracticeState(
          kpuzzle,
          filter,
          DEFAULT_BLD_SETTINGS,
          length as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8,
          selection,
        );
        const code = encodeBldState(state, DEFAULT_BLD_SETTINGS);
        expect(code[orbit === "edges" ? "corners" : "edges"]).toEqual([]);
        expect(getBldCodeLength(code)).toBe(length);
        expect(matchesBldMnemonicStarts(code, selection)).toBe(true);
      }
    },
  );

  it("constructs combined lengths through 13 with one mnemonic head removed", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const available = getBldMnemonicPracticeLetters(DEFAULT_BLD_SETTINGS);
    const selection = {
      edges: available.edges,
      corners: available.corners.filter((letter) => letter !== "S"),
    };
    for (let length = 1; length <= 13; length += 1) {
      const state = createMnemonicPracticeState(
        kpuzzle,
        "none",
        DEFAULT_BLD_SETTINGS,
        length as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13,
        selection,
      );
      const code = encodeBldState(state, DEFAULT_BLD_SETTINGS);
      expect(getBldCodeLength(code)).toBe(length);
      expect(matchesBldMnemonicStarts(code, selection)).toBe(true);
    }
  });

  it("rejects an exact length that the selected heads cannot construct", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    expect(() => createMnemonicPracticeState(
      kpuzzle,
      "none",
      DEFAULT_BLD_SETTINGS,
      6,
      { edges: ["G"], corners: ["A"] },
    )).toThrow("无法用所选首字母构造长度等于 6 的 code");
  });
});
