import { describe, expect, it } from "vitest";
import { KPattern } from "cubing/kpuzzle";
import { puzzles } from "cubing/puzzles";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import {
  detectBldTransitionCode,
  encodeBldState,
} from "./bldEncoder";
import {
  areBldCornersSolved,
  areBldEdgesSolved,
} from "./bldState";

describe("BLD state and ChiChu encoding", () => {
  async function fixture(
    edit: (data: {
      EDGES: { pieces: number[]; orientation: number[] };
      CORNERS: { pieces: number[]; orientation: number[] };
    }) => void,
  ): Promise<KPattern> {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const data = structuredClone(kpuzzle.defaultPattern().patternData);
    edit(data as typeof data & {
      EDGES: { pieces: number[]; orientation: number[] };
      CORNERS: { pieces: number[]; orientation: number[] };
    });
    return new KPattern(kpuzzle, data);
  }

  it("reports a solved cube with empty edge and corner code", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const state = kpuzzle.defaultPattern();

    expect(areBldEdgesSolved(state)).toBe(true);
    expect(areBldCornersSolved(state)).toBe(true);
    expect(encodeBldState(state, DEFAULT_BLD_SETTINGS)).toMatchObject({
      edges: [],
      corners: [],
      display: {
        edges: "已复原",
        corners: "已复原",
      },
    });
  });

  it("encodes a non-trivial state and distinguishes both orbits", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const state = kpuzzle.defaultPattern().applyAlg("R U");
    const code = encodeBldState(state, DEFAULT_BLD_SETTINGS);

    expect(areBldEdgesSolved(state)).toBe(false);
    expect(areBldCornersSolved(state)).toBe(false);
    expect(code.edges.length).toBeGreaterThan(0);
    expect(code.corners.length).toBeGreaterThan(0);
    expect(code.display.edges).not.toBe("已复原");
    expect(code.display.corners).not.toBe("已复原");
  });

  it("accepts every selectable directed buffer sticker", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const state = kpuzzle.defaultPattern().applyAlg("R U F");

    expect(() =>
      encodeBldState(state, {
        ...DEFAULT_BLD_SETTINGS,
        edgeBuffer: "FU",
        cornerBuffer: "FRU",
      }),
    ).not.toThrow();
  });

  it("closes external cycles when the buffer is already solved", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const code = encodeBldState(
      kpuzzle.defaultPattern().applyAlg("R2"),
      DEFAULT_BLD_SETTINGS,
    );

    expect(code.edges.length).toBeGreaterThan(2);
    expect(code.edges[0]).toBe(code.edges[2]);
  });

  it("covers fixed flips, twists, parity, and solved-orbit filters", async () => {
    const flippedEdges = await fixture((data) => {
      data.EDGES.orientation[0] = 1;
      data.EDGES.orientation[1] = 1;
    });
    const twistedCorners = await fixture((data) => {
      data.CORNERS.orientation[0] = 1;
      data.CORNERS.orientation[1] = 2;
    });
    const parity = await fixture((data) => {
      [data.EDGES.pieces[1], data.EDGES.pieces[2]] = [
        data.EDGES.pieces[2],
        data.EDGES.pieces[1],
      ];
      [data.CORNERS.pieces[1], data.CORNERS.pieces[2]] = [
        data.CORNERS.pieces[2],
        data.CORNERS.pieces[1],
      ];
    });
    const cornersOnly = await fixture((data) => {
      [data.CORNERS.pieces[0], data.CORNERS.pieces[1], data.CORNERS.pieces[2]] =
        [1, 2, 0];
    });
    const edgesOnly = await fixture((data) => {
      [data.EDGES.pieces[0], data.EDGES.pieces[1], data.EDGES.pieces[2]] =
        [1, 2, 0];
    });

    expect(
      encodeBldState(flippedEdges, DEFAULT_BLD_SETTINGS).edges,
    ).toEqual(["G", "H"]);
    expect(
      encodeBldState(twistedCorners, DEFAULT_BLD_SETTINGS).corners,
    ).toEqual(["G", "H"]);
    const parityCode = encodeBldState(parity, DEFAULT_BLD_SETTINGS);
    expect(parityCode.edges.length % 2).toBe(1);
    expect(parityCode.corners.length % 2).toBe(1);
    expect(encodeBldState(cornersOnly, DEFAULT_BLD_SETTINGS).edges).toEqual([]);
    expect(encodeBldState(edgesOnly, DEFAULT_BLD_SETTINGS).corners).toEqual([]);
  });

  it("changes code with the buffer but not with display orientation metadata", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const state = kpuzzle.defaultPattern().applyAlg("R U F2");
    const base = encodeBldState(state, DEFAULT_BLD_SETTINGS);
    const otherBuffer = encodeBldState(state, {
      ...DEFAULT_BLD_SETTINGS,
      edgeBuffer: "UR",
      cornerBuffer: "URB",
    });
    const otherOrientation = encodeBldState(state, {
      ...DEFAULT_BLD_SETTINGS,
      orientation: { up: "yellow", front: "blue" },
    });

    expect(otherBuffer.edges).not.toEqual(base.edges);
    expect(otherBuffer.corners).not.toEqual(base.corners);
    expect(otherOrientation.edges).toEqual(base.edges);
    expect(otherOrientation.corners).toEqual(base.corners);
  });

  it("uses custom letters for generated and detected code", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const state = await fixture((data) => {
      [data.EDGES.pieces[0], data.EDGES.pieces[1], data.EDGES.pieces[2]] =
        [1, 2, 0];
    });
    const settings = structuredClone(DEFAULT_BLD_SETTINGS);
    [settings.letters.edges.UR, settings.letters.edges.UF] = [
      settings.letters.edges.UF,
      settings.letters.edges.UR,
    ];
    [settings.letters.edges.RU, settings.letters.edges.FU] = [
      settings.letters.edges.FU,
      settings.letters.edges.RU,
    ];

    expect(encodeBldState(state, settings).scheme).toBe("custom");
    expect(detectBldTransitionCode(state, solved, settings)?.edgeTargets)
      .toEqual(encodeBldState(state, settings).edges);
  });
});
