import { describe, expect, it } from "vitest";
import { puzzles } from "cubing/puzzles";
import type { CubeState } from "../cube/cubeTypes";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import { calculateCorrection } from "../scramble/correctionCalculator";
import type { TimedMove } from "../types/moves";
import { createBldCodeUnitsFromSolveCode } from "./bldCodeUnits";
import { encodeBldState } from "./bldEncoder";
import { analyzeBldProgress } from "./bldProgressAnalyzer";

const EDGE_CYCLE = "R U' R U R U R U' R' U' R2";
const CORNER_CYCLE = "R U R' D R U' R' D'";
const PARITY =
  "R U R' U' R' F R2 U' R' U' R U R' F'";
const EDGE_FLIP =
  "M' U M' U M' U2 M U M U M U2";
const CORNER_TWIST =
  "U R U R' U R U2 R' L' U' L U' L' U2 L U'";
const REPORTED_FIVE_EDGE_SCRAMBLE =
  "R2 B L' F U L2 F D L' B U R2 L2 D2 B2 L2 B2 U F2 U2 R2 L2";
const REPORTED_FIVE_EDGE_SOLUTION =
  "L' L' L2 L2 L2 L2 L2 L2 D' R2 B' F U F' U' B F' L F L' R2 D L2 B B L R2 L F' L' B' F U F U' S D2 U' B2 D U' D' F D S D' F' D S' D' U U U F' U' S' U F U' S U' L D2 U F' U' S' U F U' S D2 L'";
const REPORTED_SEVEN_EDGE_SCRAMBLE =
  "R2 F' U' R' U' B2 U' L U B R2 L2 U F2 D' B2 U' D' F2 B2 L2 U2";
const REPORTED_SEVEN_EDGE_SOLUTION =
  "D R2 B L L' R B' M' B2 L' R D' M' L' F' R2 U' R2 L2 M2 D' M D2 M' D' M2 L2 R2 E' R M' M' D' M D2 M' D' M2 R' E L F R' M' M' D L' R F2 M' F M2 R U U U R' L' R M' L R' D L' R F2 M' F M' L R' L2 M' D M' D M' D M' D L' R F L' R U M U M U L2 R S' U M' U M' U M' U2 L' R B L' R D L' R F2 F' E R'";
const REPORTED_REORDERED_EDGE_SCRAMBLE =
  "R2 F B2 R U' D F' R L' F' U' R2 U R2 L2 D B2 L2 D2 B2 U F2";
const REPORTED_REORDERED_EDGE_SOLUTION =
  "L' D R R B F' U' F U S' U' F' U U2 R' D U' R D D D' U B' E' B2 E B' E' D2 F' U' U2 D2 R' U' E2 B' E B2 E' B' E2 U R D2 D D' U R E' R2 E R E' D' U2 D U' E' B' D' U R2 E' R' E2 U2 U D' F' B R B' R' S' R B R' L' R";
const REPORTED_GENERATED_CODE_OVERRIDE_SCRAMBLE =
  "L' F B2 R' F2 U' B' D B R2 D' R2 U' B2 L2 B2 D' B2 D2 R2 U2";
const REPORTED_GENERATED_CODE_OVERRIDE_SOLUTION =
  "R S R' F R S' R' F' R R' R R' R' D' L2 R' F R S R' F' R S' L2 D R B L R' L' R B M' B2 L' R D M' L' R F' L2 R2 L B' L' S L B L' F B' U2 D2 U' B' F R' L F' M F2 R' L D' M S' R R M M D R' L B2 M B M2 R'";
const REPORTED_ACTUAL_FINAL_CODES_SCRAMBLE =
  "R2 U R F B L F2 B2 L' U2 B U L2 U L2 F2 D' B2 D' F2 U' B2";
const REPORTED_ACTUAL_FINAL_CODES_SOLUTION =
  "L L' R B M' B2 L' R D M' L' R2 L B' L' S L B L' S' R2 R' U L2 L' R F L R' D2 L' R F M' L2 B' R U' R' L2 L R' M' D L' R F F M' F M2 L2 R U R L' L R' M' D L' R F F R' L D M' M' R' L U R2 L' R' B R S' R' B' R S L R2 U'";
const REPORTED_IM_BOUNDARY_SOLUTION =
  "B B L B' F U F' U' S U F U' U' B B D D B F' R' F R F B' D' F' D D2 L D2 U' U' E E R U' D B2 E B E2 D2 U2 U L' D' M U R' U' L R' F R F' B L F' D' D' B2 F' S' F B' R F' B U2 S' U S2 F B2 D' D' D'";
const REPORTED_IM_BOUNDARY_SCRAMBLE =
  "R2 U' B L U2 F B' L2 U' L' U' B2 L2 U2 F2 D' R2 F2 R2 D R2 L2";
const REPORTED_COMBINED_EDGE_FLIPS_SCRAMBLE =
  "R F L' U R2 D2 R' F' D F' R2 B2 L2 U2 F2 U B2 D R2 U2 R2 F2";
const REPORTED_COMBINED_EDGE_FLIPS_SOLUTION =
  "L' B' R' L' R B R' L U U L' R B L R' R B L R R B B L L' R B' L R' U U L' R B' L R' L' B B R' R' B B R' L' R B' M' B B L' R D' M' R F F U L2 L' R F' M' F2 L' R U' M' L' L' D' F2 D' B B M' U M' U M' U2 L' R B M B L' R D D F2 U B2";

function tokens(alg: string): string[] {
  return alg.split(/\s+/).filter(Boolean);
}

function timedMoves(
  alg: string,
  startMs = 0,
  intervalMs = 100,
): TimedMove[] {
  return tokens(alg).map((move, index) => ({
    index,
    move,
    tMs: startMs + index * intervalMs,
  }));
}

function changedCubies(state: CubeState): number {
  return (["EDGES", "CORNERS"] as const).reduce((total, orbit) => {
    const data = state.patternData[orbit];
    return total + data.pieces.reduce(
      (count, piece, position) =>
        count +
        Number(
          piece !== position || data.orientation[position] !== 0,
        ),
      0,
    );
  }, 0);
}

describe("BLD progress analyzer", () => {
  it("detects a buffer edge cycle and names it with encoder code", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const moves = timedMoves(EDGE_CYCLE);
    const initial = solved.applyAlg(
      calculateCorrection(tokens(EDGE_CYCLE)).join(" "),
    );
    const expectedCode = encodeBldState(
      initial,
      DEFAULT_BLD_SETTINGS,
    );

    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(expectedCode.edges).toHaveLength(2);
    expect(result.diagnostics).toEqual([]);
    expect(result.detectedSteps).toMatchObject([
      {
        id: "bld-1",
        kind: "bld-edge-cycle",
        label: `棱${expectedCode.edges.join("")}`,
        startMoveIndex: 0,
        endMoveIndex: moves.length - 1,
      },
    ]);
    expect(result.progress.units).toMatchObject([
      {
        source: "player",
        stepId: "bld-1",
        label: `棱${expectedCode.edges.join("")}`,
      },
    ]);
  });

  it("detects a corner cycle independently of generated order", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const moves = timedMoves(CORNER_CYCLE);
    const initial = solved.applyAlg(
      calculateCorrection(tokens(CORNER_CYCLE)).join(" "),
    );
    const expectedCode = encodeBldState(
      initial,
      DEFAULT_BLD_SETTINGS,
    );

    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(expectedCode.corners).toHaveLength(2);
    expect(result.detectedSteps).toMatchObject([
      {
        kind: "bld-corner-cycle",
        label: `角${expectedCode.corners.join("")}`,
      },
    ]);
  });

  it("creates a variable-length chronological list for consecutive cycles", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const combined = `${EDGE_CYCLE} ${CORNER_CYCLE}`;
    const moves = timedMoves(combined);
    const initial = solved.applyAlg(
      calculateCorrection(tokens(combined)).join(" "),
    );
    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(result.detectedSteps).toHaveLength(2);
    expect(result.detectedSteps).toMatchObject([
      {
        id: "bld-1",
        kind: "bld-edge-cycle",
        startMoveIndex: 0,
        endMoveIndex: tokens(EDGE_CYCLE).length - 1,
      },
      {
        id: "bld-2",
        kind: "bld-corner-cycle",
        startMoveIndex: tokens(EDGE_CYCLE).length,
        endMoveIndex: moves.length - 1,
      },
    ]);
    expect(
      result.progress.units.map((unit) => unit.source),
    ).toEqual(["player", "player"]);
  });

  it("keeps detecting generated-code cycles when a cycle break does not reduce the changed-cubie count", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const first = `U' ${EDGE_CYCLE} U`;
    const second = `U ${EDGE_CYCLE} U'`;
    const combined = `${first} ${second}`;
    const moves = timedMoves(combined);
    const initial = solved.applyAlg(
      calculateCorrection(tokens(combined)).join(" "),
    );
    const afterFirst = initial.applyAlg(first);
    const generatedUnits = createBldCodeUnitsFromSolveCode(
      encodeBldState(initial, DEFAULT_BLD_SETTINGS),
    ).units;
    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(generatedUnits).toHaveLength(2);
    expect(changedCubies(afterFirst)).toBe(changedCubies(initial));
    expect(result.diagnostics).toEqual([]);
    expect(result.detectedSteps).toHaveLength(2);
    expect(
      result.progress.units.map((unit) => unit.source),
    ).toEqual(["player", "player"]);
    expect(result.detectedSteps.at(-1)).toMatchObject({
      id: "bld-2",
      endMoveIndex: moves.length - 1,
      endMs: moves.at(-1)!.tMs,
    });
    expect(result.progress.trustedThroughMoveIndex).toBe(
      moves.length - 1,
    );
  });

  it("detects all five generated edge-code stages from the reported solve", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const initial = solved.applyAlg(REPORTED_FIVE_EDGE_SCRAMBLE);
    const moves = timedMoves(REPORTED_FIVE_EDGE_SOLUTION);
    expect(
      initial
        .applyAlg(REPORTED_FIVE_EDGE_SOLUTION)
        .experimentalIsSolved({
          ignorePuzzleOrientation: true,
          ignoreCenterOrientation: true,
        }),
    ).toBe(true);
    const generatedUnits = createBldCodeUnitsFromSolveCode(
      encodeBldState(initial, DEFAULT_BLD_SETTINGS),
    ).units;
    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings: DEFAULT_BLD_SETTINGS,
    });
    expect(generatedUnits.map((unit) => unit.label)).toEqual([
      "棱ML",
      "棱ZO",
      "棱RS",
      "棱XG",
      "棱DI",
    ]);
    expect(result.detectedSteps.map((step) => step.label)).toEqual([
      "棱ML",
      "棱ZO",
      "棱RS",
      "棱XG",
      "棱DI",
    ]);
    expect(result.detectedSteps.map((step) => step.endMoveIndex)).toEqual([
      22,
      38,
      50,
      60,
      72,
    ]);
    expect(result.diagnostics).toEqual([]);
    expect(result.detectedSteps.at(-1)?.endMs).toBe(
      moves.at(-1)!.tMs,
    );
  });

  it("does not copy generated labels when slice-turn state transitions differ", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const initial = solved.applyAlg(REPORTED_SEVEN_EDGE_SCRAMBLE);
    const moves = timedMoves(REPORTED_SEVEN_EDGE_SOLUTION);
    expect(
      initial
        .applyAlg(REPORTED_SEVEN_EDGE_SOLUTION)
        .experimentalIsSolved({
          ignorePuzzleOrientation: true,
          ignoreCenterOrientation: true,
        }),
    ).toBe(true);
    const generatedUnits = createBldCodeUnitsFromSolveCode(
      encodeBldState(initial, DEFAULT_BLD_SETTINGS),
    ).units;
    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings: DEFAULT_BLD_SETTINGS,
    });
    expect(generatedUnits.map((unit) => unit.label)).toEqual([
      "棱JF",
      "棱KO",
      "棱GC",
      "棱TN",
      "棱WH",
      "棱QR",
      "棱YZ",
    ]);
    const detectedLabels = result.detectedSteps.map((step) => step.label);
    expect(detectedLabels).toEqual([
      "棱JE",
      "棱KO",
      "棱CT",
      "棱NW",
      "棱GC",
    ]);
    expect(detectedLabels).not.toEqual(
      generatedUnits.map((unit) => unit.label),
    );
    expect(
      result.detectedSteps.map((step) => step.endMoveIndex),
    ).toEqual([19, 27, 39, 58, 111]);
    expect(
      result.progress.units.map((unit) => unit.source),
    ).toEqual(Array.from({ length: 5 }, () => "player"));
    expect(result.progress.trustedThroughMoveIndex).toBe(70);
  });

  it("keeps an actual re-encoded final cycle instead of the generated-order fallback", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const initial = solved.applyAlg(REPORTED_REORDERED_EDGE_SCRAMBLE);
    const moves = timedMoves(REPORTED_REORDERED_EDGE_SOLUTION);
    expect(
      initial
        .applyAlg(REPORTED_REORDERED_EDGE_SOLUTION)
        .experimentalIsSolved({
          ignorePuzzleOrientation: true,
          ignoreCenterOrientation: true,
        }),
    ).toBe(true);
    const generatedUnits = createBldCodeUnitsFromSolveCode(
      encodeBldState(initial, DEFAULT_BLD_SETTINGS),
    ).units;
    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(generatedUnits.map((unit) => unit.label)).toEqual([
      "棱GD",
      "棱PR",
      "棱SJ",
      "棱ZN",
      "棱KF",
      "棱XH",
    ]);
    const detectedLabels = result.detectedSteps.map((step) => step.label);
    expect(detectedLabels).toEqual([
      "棱SJ",
      "棱ZN",
      "棱KF",
      "棱XH",
      "棱CO",
      "棱QT",
    ]);
    expect(detectedLabels).not.toEqual(
      generatedUnits.map((unit) => unit.label),
    );
    expect(result.detectedSteps.at(-1)).toMatchObject({
      edgeTargets: ["Q", "T"],
      endMoveIndex: moves.length - 1,
    });
    expect(result.progress.trustedThroughMoveIndex).toBe(
      moves.length - 1,
    );
    expect(result.diagnostics).toEqual([]);
  });

  it("does not let generated code SG override the actual SW cycle", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const initial = solved.applyAlg(
      REPORTED_GENERATED_CODE_OVERRIDE_SCRAMBLE,
    );
    const moves = timedMoves(REPORTED_GENERATED_CODE_OVERRIDE_SOLUTION);
    expect(
      initial
        .applyAlg(REPORTED_GENERATED_CODE_OVERRIDE_SOLUTION)
        .experimentalIsSolved({
          ignorePuzzleOrientation: true,
          ignoreCenterOrientation: true,
        }),
    ).toBe(true);
    const generatedUnits = createBldCodeUnitsFromSolveCode(
      encodeBldState(initial, DEFAULT_BLD_SETTINGS),
    ).units;
    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(generatedUnits.map((unit) => unit.label)).toEqual([
      "棱CR",
      "棱ZI",
      "棱EM",
      "棱LO",
      "棱SG",
      "棱WG",
    ]);
    const detectedLabels = result.detectedSteps.map((step) => step.label);
    expect(detectedLabels).toEqual([
      "棱CR",
      "棱ZI",
      "棱EM",
      "棱LO",
      "棱SW",
      "棱GW",
    ]);
    expect(detectedLabels).not.toEqual(
      generatedUnits.map((unit) => unit.label),
    );
    expect(result.diagnostics).toEqual([]);
  });

  it("derives the reported final JS and QS cycles from player moves", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const initial = solved.applyAlg(REPORTED_ACTUAL_FINAL_CODES_SCRAMBLE);
    const moves = timedMoves(REPORTED_ACTUAL_FINAL_CODES_SOLUTION);
    expect(
      initial
        .applyAlg(REPORTED_ACTUAL_FINAL_CODES_SOLUTION)
        .experimentalIsSolved({
          ignorePuzzleOrientation: true,
          ignoreCenterOrientation: true,
        }),
    ).toBe(true);
    const generatedUnits = createBldCodeUnitsFromSolveCode(
      encodeBldState(initial, DEFAULT_BLD_SETTINGS),
    ).units;
    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(generatedUnits.map((unit) => unit.label)).toEqual([
      "棱XH",
      "棱DO",
      "棱NZ",
      "棱FK",
      "棱QI",
      "棱TI",
    ]);
    const detectedLabels = result.detectedSteps.map((step) => step.label);
    expect(detectedLabels).not.toEqual(
      generatedUnits.map((unit) => unit.label),
    );
    expect(detectedLabels.slice(-2)).toEqual(["棱QS", "棱JS"]);
    expect(result.diagnostics).toEqual([]);
  });

  it("keeps the reported IM cycle boundary after GZ and CP", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const moves = timedMoves(REPORTED_IM_BOUNDARY_SOLUTION);
    const initial = solved.applyAlg(REPORTED_IM_BOUNDARY_SCRAMBLE);
    const generatedUnits = createBldCodeUnitsFromSolveCode(
      encodeBldState(initial, DEFAULT_BLD_SETTINGS),
    ).units;
    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "dnf",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(generatedUnits.map((unit) => unit.label)).toEqual([
      "棱GZ",
      "棱CP",
      "棱IM",
      "棱FX",
      "棱KS",
    ]);
    expect(result.detectedSteps).toMatchObject([
      {
        id: "bld-1",
        label: "棱GZ",
        startMoveIndex: 0,
        endMoveIndex: 14,
      },
      {
        id: "bld-2",
        label: "棱CP",
        startMoveIndex: 15,
        endMoveIndex: 27,
      },
      {
        id: "bld-error",
        kind: "bld-error",
        startMoveIndex: 28,
        endMoveIndex: moves.length - 1,
      },
    ]);
    expect(result.progress.units.map((unit) => ({
      label: unit.label,
      source: unit.source,
    }))).toEqual([
      { label: "棱GZ", source: "player" },
      { label: "棱CP", source: "player" },
      { label: "棱IM", source: "inferred" },
      { label: "棱FX", source: "inferred" },
      { label: "棱KS", source: "inferred" },
    ]);
    expect(result.progress.trustedThroughMoveIndex).toBe(27);
    expect(result.progress.errorStepId).toBe("bld-error");
  });

  it("recognizes a four-cubie parity as one step", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const moves = timedMoves(PARITY);
    const initial = solved.applyAlg(
      calculateCorrection(tokens(PARITY)).join(" "),
    );

    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(result.detectedSteps).toMatchObject([
      {
        kind: "bld-parity",
        label: "奇偶",
      },
    ]);
    expect(result.progress.units).toMatchObject([
      {
        kind: "parity",
        label: "奇偶",
        source: "player",
      },
    ]);
  });

  it.each([
    ["edge flip", EDGE_FLIP, "bld-edge-cycle", "棱"],
    ["corner twist", CORNER_TWIST, "bld-corner-cycle", "角"],
  ])(
    "names a %s with the same two-letter cycle rule",
    async (_name, alg, kind, labelPrefix) => {
      const kpuzzle = await puzzles["3x3x3"].kpuzzle();
      const solved = kpuzzle.defaultPattern();
      const moves = timedMoves(alg);
      const initial = solved.applyAlg(
        calculateCorrection(tokens(alg)).join(" "),
      );

      const result = analyzeBldProgress({
        initialState: initial,
        solvedState: solved,
        moves,
        durationMs: moves.at(-1)!.tMs,
        outcome: "completed",
        settings: DEFAULT_BLD_SETTINGS,
      });

      expect(result.detectedSteps).toHaveLength(1);
      expect(result.detectedSteps[0].kind).toBe(kind);
      expect(result.detectedSteps[0].label).toMatch(
        new RegExp(`^${labelPrefix}[A-Z]{2}$`),
      );
    },
  );

  it("keeps the whole unrecognized DNF tail as one error step", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const firstMoves = timedMoves(EDGE_CYCLE);
    const initial = solved
      .applyMove("U")
      .applyAlg(calculateCorrection(tokens(EDGE_CYCLE)).join(" "));
    const tail = ["R", "U", "F"].map((move, index) => ({
      index: firstMoves.length + index,
      move,
      tMs: 2000 + index * 100,
    }));
    const moves = [...firstMoves, ...tail];

    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: 3000,
      outcome: "dnf",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(result.detectedSteps[0].kind).toBe("bld-edge-cycle");
    expect(result.detectedSteps.at(-1)).toMatchObject({
      id: "bld-error",
      kind: "bld-error",
      label: "错误",
      startMoveIndex: firstMoves.length,
      endMoveIndex: moves.length - 1,
      endMs: 3000,
    });
    expect(
      result.progress.units.filter((unit) => unit.source === "player"),
    ).toHaveLength(1);
    expect(
      result.progress.units.some((unit) => unit.source === "inferred"),
    ).toBe(true);
    expect(result.progress.errorStepId).toBe("bld-error");
  });

  it("does not create an empty error step for inspection DNF", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const initial = solved.applyMove("R");

    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves: [],
      durationMs: 0,
      outcome: "dnf",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(result.detectedSteps).toEqual([]);
    expect(result.progress.errorStepId).toBeUndefined();
    expect(
      result.progress.units.every((unit) => unit.source === "inferred"),
    ).toBe(true);
  });

  it("ignores a whole-cube rotation caused by an unmatched slice return", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const rotationLeak = "M R' L";
    const moves = timedMoves(`${EDGE_CYCLE} ${rotationLeak}`);
    const initial = solved.applyAlg(
      calculateCorrection(tokens(EDGE_CYCLE)).join(" "),
    );

    expect(
      initial
        .applyAlg(`${EDGE_CYCLE} ${rotationLeak}`)
        .experimentalIsSolved({
          ignorePuzzleOrientation: true,
          ignoreCenterOrientation: true,
        }),
    ).toBe(true);

    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.detectedSteps).toHaveLength(1);
    expect(result.detectedSteps[0]).toMatchObject({
      id: "bld-1",
      kind: "bld-edge-cycle",
      endMoveIndex: moves.length - 1,
      endMs: moves.at(-1)!.tMs,
    });
    expect(result.progress.errorStepId).toBeUndefined();
    expect(result.progress.trustedThroughMoveIndex).toBe(
      moves.length - 1,
    );
  });

  it("does not commit an incidental cycle that moves away from solved", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const edgeUndo = calculateCorrection(tokens(EDGE_CYCLE)).join(" ");
    const alg = `${EDGE_CYCLE} ${edgeUndo} ${CORNER_CYCLE}`;
    const moves = timedMoves(alg);
    const initial = solved.applyAlg(
      calculateCorrection(tokens(CORNER_CYCLE)).join(" "),
    );

    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.detectedSteps).toHaveLength(1);
    expect(result.detectedSteps[0]).toMatchObject({
      id: "bld-1",
      kind: "bld-corner-cycle",
      startMoveIndex: 0,
      endMoveIndex: moves.length - 1,
    });
    expect(result.progress.errorStepId).toBeUndefined();
  });

  it("never labels a completed unrecognized tail as a DNF error step", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const moves = timedMoves("R");
    const initial = solved.applyMove("R'");

    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(result.detectedSteps).toEqual([]);
    expect(result.progress.errorStepId).toBeUndefined();
    expect(result.diagnostics).toContain(
      "bld-completed-unrecognized-tail",
    );
  });

  it("records two edge flips completed by one algorithm as AJ KL", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const initial = solved.applyAlg(REPORTED_COMBINED_EDGE_FLIPS_SCRAMBLE);
    const moves = timedMoves(REPORTED_COMBINED_EDGE_FLIPS_SOLUTION);
    const settings = structuredClone(DEFAULT_BLD_SETTINGS);
    [settings.letters.edges.DF, settings.letters.edges.UF] =
      [settings.letters.edges.UF, settings.letters.edges.DF];

    expect(
      initial
        .applyAlg(REPORTED_COMBINED_EDGE_FLIPS_SOLUTION)
        .experimentalIsSolved({
          ignorePuzzleOrientation: true,
          ignoreCenterOrientation: true,
        }),
    ).toBe(true);

    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings,
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.detectedSteps.at(-1)).toMatchObject({
      kind: "bld-edge-cycle",
      label: "棱AJ KL",
      edgeTargets: ["A", "J", "K", "L"],
      endMoveIndex: moves.length - 1,
    });
    expect(result.progress.units.at(-1)).toMatchObject({
      label: "棱AJ KL",
      edgeTargets: ["A", "J", "K", "L"],
      source: "player",
    });
  });
});
