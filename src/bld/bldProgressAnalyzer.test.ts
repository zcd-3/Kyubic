import { describe, expect, it } from "vitest";
import { puzzles } from "cubing/puzzles";
import type { CubeState } from "../cube/cubeTypes";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import { validFrontColors } from "../orientation/fixedOrientation";
import { calculateCorrection } from "../scramble/correctionCalculator";
import type { TimedMove } from "../types/moves";
import {
  CUBE_COLORS,
  type BldSettings,
  type CornerBufferSticker,
  type EdgeBufferSticker,
} from "./bldTypes";
import { createBldCodeUnitsFromSolveCode } from "./bldCodeUnits";
import { encodeBldState } from "./bldEncoder";
import {
  analyzeBldProgress,
  BLD_COMPLETED_UNRECOGNIZED_TAIL,
} from "./bldProgressAnalyzer";

const EDGE_CYCLE = "R U' R U R U R U' R' U' R2";
const CORNER_CYCLE = "R U R' D R U' R' D'";
const CORNER_FG =
  "R' U' L U R U R' D R U' R' D' U' L' U R";
const CORNER_GQ =
  "U D R' F' R U R' D R U' R' D' F R D' U'";
const CORNER_KG =
  "U R' D R D' R' D R U' R' D' R D R' D' R";
const CORNER_GZ = `D2 ${CORNER_GQ} D2`;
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
const REPORTED_COMBINED_CORNER_TWISTS_SCRAMBLE =
  "R U R' U' R U R' U' D' U R U' R' U R U' R' D";
const REPORTED_COMBINED_CORNER_TWISTS_SOLUTION =
  "D' R U R' U' R U R' U' D U R U' R' U R U' R'";
const REPORTED_MISSING_EDGE_STEPS_SCRAMBLE =
  "B' R2 B D2 R2 L U B' L U R2 D2 F2 L2 D2 B2 D R2 D' R2";
const REPORTED_MISSING_EDGE_STEPS_SOLUTION =
  "D' D' B' R' D R U R' D' R U' B D D L' B D' D' U2 R' D' R U2 R' D R D2 B' L L' D' U' R' D R U R' D' R D L D2 U R' D' R U' R' D R D2 B L R M U M' U2 L' R B M' R' L' D' L2 M2 B L' R D2 M' D M' M' L2 S' R' B R S R' B' R R2 U' L2 M' M' D' M D2 M' D' L R' M' L2 F R2 F'";
const REPORTED_MISSING_CORNER_STEPS_SCRAMBLE =
  "U F U F L F' D2 R' U' L2 B U' F2 U R2 U L2 D2 L2 U";
const REPORTED_MISSING_CORNER_STEPS_SOLUTION =
  "R L' R' F R S R' F' R S' L R' S R' F R S' R' F' R R2 D L2 L' R B M' B2 L' R D M' L2 U' R2 L R' L B' L' S L B L' S' L' R L2 M' M' D' M D2 M' D' M' L R' L2 L2 F B R' F' R B' R' F R F' L' L' L' F D2 R' F' R B2 R' F R B2 D' D' F' L L' F2 B' R' F R B R' F' R F F L F' B R' F R B' R' F' R F R B R' U' R B R' B' R' U R2 B' R' B'";
const REPORTED_91_96_ACTUAL_SOLUTION =
  "R L' R' F R S R' F' R S' L R' S R' F R S' R' F' R R R D L L L' R B M' B B L' R D M' L L U' R R L R' L B' L' S L B L' S' L' R L L M' M' D' M D' D' R' L B' M' L R' D U R' D' R U' R' D R D' L' L' L' D' D D B' B' R' D' R U U R' D R U2 B' B' D' D2 U' R' D R U R' D' R D D L D' U R' D R U' R' D' R D R U R' F' R U R' U' R' F R R U' R' U'";
const REPORTED_SINGLE_EDGE_STEP_SCRAMBLE =
  "R U2 R2 U' F2 L B' U2 D F' R2 B2 D L2 B2 U F2 U F2 U2 F2 D'";
const REPORTED_SINGLE_EDGE_STEP_SOLUTION =
  "L B R' M2 U' M U2 M' U' M2 L' L R B' L' B L R B F' U' F U S' U' F' U D' B' U U2 D2 E2 L D' U B2 E' B E2 D D D' U' D L' D' M' D L D' M D U U2 F D2 D' U R E' R2 D' U F E' D2 B' U U B U2 D' U L E' L2 D' U B E' U2 F' R' B U' F' U B' U' F U R F' F' U' F U B U' F' U B' F F R' D F' U' F' U B' U' F U B F D' R";
const REPORTED_SMALL_CYCLE_SCRAMBLE =
  "F2 L2 B2 L' F2 L B2 L' F2 L' F2";
const REPORTED_SMALL_CYCLE_SOLUTION =
  "D R' D' R U R' D R U' D' D' R F' D R' U' R D' R' U R F R' D";
const REPORTED_SPLIT_MNEMONIC_SCRAMBLE =
  "F' U2 R D2 R L2 B F2 L' F2 B2 D2 L' U2 L' B2 R B2";
const REPORTED_SPLIT_MNEMONIC_SOLUTION =
  "R' U2 R' D' R U U R' D R R R R D R' U2 R D' R' U U R' D' U' R D R' U R D' R' D D R' B R U R' D' R U' R' D B' R D' R' D' R U R' D R U' U R' D R U' R' D' R";

function tokens(alg: string): string[] {
  return alg.split(/\s+/).filter(Boolean);
}

function expandDoubleTurns(alg: string): string {
  return tokens(alg)
    .flatMap((move) => move.endsWith("2") ? [move[0], move[0]] : [move])
    .join(" ");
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

function restoredCubies(before: CubeState, after: CubeState): number {
  return (["EDGES", "CORNERS"] as const).reduce((total, orbit) => {
    const beforeData = before.patternData[orbit];
    const afterData = after.patternData[orbit];
    return total + beforeData.pieces.reduce(
      (count, piece, position) =>
        count + Number(
          (piece !== position || beforeData.orientation[position] !== 0) &&
          afterData.pieces[position] === position &&
          afterData.orientation[position] === 0,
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

  it("keeps split visible steps while combining the actual mnemonic code", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const solution = `${CORNER_FG} ${CORNER_GQ}`;
    const moves = timedMoves(solution);
    const initial = solved.applyAlg(
      calculateCorrection(tokens(solution)).join(" "),
    );

    expect(encodeBldState(initial, DEFAULT_BLD_SETTINGS).corners.join(""))
      .toBe("FQ");

    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(result.detectedSteps.map((step) => step.label)).toEqual([
      "角FG",
      "角GQ",
    ]);
    expect(result.progress.units.map((unit) => unit.label)).toEqual([
      "角FG",
      "角GQ",
    ]);
    expect(result.progress.mnemonicUnits?.map((unit) => unit.label))
      .toEqual(["角FQ"]);
    expect(result.progress.mnemonicUnits?.[0].stepId).toBeUndefined();
  });

  it("keeps a zero-progress floating bridge as two visible steps", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const solution = [
      CORNER_FG,
      CORNER_GQ,
      CORNER_FG,
      CORNER_FG,
      CORNER_CYCLE,
    ].join(" ");
    const moves = timedMoves(solution);
    const initial = solved.applyAlg(
      calculateCorrection(tokens(solution)).join(" "),
    );
    const afterFirst = initial.applyAlg(CORNER_FG);

    expect(restoredCubies(initial, afterFirst)).toBe(0);
    expect(
      createBldCodeUnitsFromSolveCode(
        encodeBldState(afterFirst, DEFAULT_BLD_SETTINGS),
      ).units,
    ).toHaveLength(
      createBldCodeUnitsFromSolveCode(
        encodeBldState(initial, DEFAULT_BLD_SETTINGS),
      ).units.length,
    );

    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(result.detectedSteps.slice(0, 2).map((step) => step.label))
      .toEqual(["角FG", "角GQ"]);
    expect(result.detectedSteps.slice(0, 2).map((step) => step.endMoveIndex))
      .toEqual([
        tokens(CORNER_FG).length - 1,
        tokens(`${CORNER_FG} ${CORNER_GQ}`).length - 1,
      ]);
    expect(result.diagnostics).toEqual([]);
  });

  it("keeps a zero-progress corner twist in a KZ to KG plus GZ split", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const settings = structuredClone(DEFAULT_BLD_SETTINGS);
    [settings.letters.corners.RBU, settings.letters.corners.RUF] =
      [settings.letters.corners.RUF, settings.letters.corners.RBU];
    const solution = `${CORNER_KG} ${CORNER_GZ}`;
    const moves = timedMoves(solution);
    const initial = solved.applyAlg(
      calculateCorrection(tokens(solution)).join(" "),
    );
    const afterKg = initial.applyAlg(CORNER_KG);

    expect(encodeBldState(initial, settings).corners.join("")).toBe("KZ");
    expect(encodeBldState(afterKg, settings).corners.join("")).toBe("GZ");
    expect(restoredCubies(initial, afterKg)).toBe(0);

    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings,
    });

    expect(result.detectedSteps.map((step) => step.label)).toEqual([
      "角KG",
      "角GZ",
    ]);
    expect(result.detectedSteps.map((step) => step.endMoveIndex)).toEqual([
      tokens(CORNER_KG).length - 1,
      tokens(solution).length - 1,
    ]);
    expect(result.progress.units.map((unit) => unit.label)).toEqual([
      "角KG",
      "角GZ",
    ]);
    expect(result.progress.mnemonicUnits?.map((unit) => unit.label))
      .toEqual(["角KZ"]);
    expect(result.diagnostics).toEqual([]);
  });

  it("keeps a multi-pair small cycle in the implicit mnemonic chain", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const initial = solved.applyAlg(REPORTED_SMALL_CYCLE_SCRAMBLE);
    const moves = timedMoves(REPORTED_SMALL_CYCLE_SOLUTION);

    expect(
      initial
        .applyAlg(REPORTED_SMALL_CYCLE_SOLUTION)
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

    expect(result.detectedSteps.map((step) => step.label))
      .toEqual(["角GN", "角XG"]);
    expect(result.progress.mnemonicUnits).toMatchObject([{
      kind: "corner-cycle",
      label: "角GN XG",
      cornerTargets: ["G", "N", "X", "G"],
      source: "player",
      stepId: undefined,
    }]);
    expect(result.diagnostics).toEqual([]);
  });

  it("keeps confirmed split cycles intact in the implicit mnemonic chain", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const initial = solved.applyAlg(REPORTED_SPLIT_MNEMONIC_SCRAMBLE);
    const moves = timedMoves(REPORTED_SPLIT_MNEMONIC_SOLUTION);

    expect(
      initial
        .applyAlg(REPORTED_SPLIT_MNEMONIC_SOLUTION)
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

    expect(result.progress.units.map((unit) => unit.label)).toEqual([
      "角FG",
      "角BG",
      "角GP",
      "角RG",
      "角GZ",
      "角MG",
    ]);
    expect(result.progress.mnemonicUnits?.map((unit) => unit.label)).toEqual([
      "角FG",
      "角BP",
      "角RZ",
      "角MG",
    ]);
    expect(result.diagnostics).toEqual([]);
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

  it("keeps both stickers of one twisted corner as one visible stage", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const moves = timedMoves(CORNER_TWIST);
    const initial = solved.applyAlg(
      calculateCorrection(tokens(CORNER_TWIST)).join(" "),
    );
    const settings = structuredClone(DEFAULT_BLD_SETTINGS);
    [settings.letters.corners.ULF, settings.letters.corners.RUF] =
      [settings.letters.corners.RUF, settings.letters.corners.ULF];
    [settings.letters.corners.FUL, settings.letters.corners.URB] =
      [settings.letters.corners.URB, settings.letters.corners.FUL];

    expect(encodeBldState(initial, settings).corners).toEqual(["K", "G"]);

    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings,
    });

    expect(result.detectedSteps).toMatchObject([{
      kind: "bld-corner-cycle",
      label: "角KG",
      cornerTargets: ["K", "G"],
    }]);
    expect(result.diagnostics).toEqual([]);
  });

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

  it("records the reported two corner twists as one XZ RS step", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const initial = solved.applyAlg(REPORTED_COMBINED_CORNER_TWISTS_SCRAMBLE);
    const moves = timedMoves(REPORTED_COMBINED_CORNER_TWISTS_SOLUTION);

    expect(
      initial
        .applyAlg(REPORTED_COMBINED_CORNER_TWISTS_SOLUTION)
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
      kind: "bld-corner-cycle",
      cornerTargets: ["X", "Z", "R", "S"],
      startMoveIndex: 0,
      endMoveIndex: moves.length - 1,
    });
    expect(result.detectedSteps[0].label).toMatch(/XZ RS$/);
    expect(result.progress.units).toMatchObject([{
      cornerTargets: ["X", "Z", "R", "S"],
      source: "player",
    }]);
  });

  it("records three simultaneous corner twists as one step", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const tripleCornerTwist = [
      "F",
      CORNER_TWIST,
      "U",
      calculateCorrection(tokens(CORNER_TWIST)).join(" "),
      "U' F'",
    ].join(" ");
    const initial = solved.applyAlg(
      calculateCorrection(tokens(tripleCornerTwist)).join(" "),
    );
    const moves = timedMoves(tripleCornerTwist);

    expect(encodeBldState(initial, DEFAULT_BLD_SETTINGS).corners)
      .toHaveLength(6);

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
      kind: "bld-corner-cycle",
      startMoveIndex: 0,
      endMoveIndex: moves.length - 1,
    });
    expect(result.detectedSteps[0].cornerTargets).toHaveLength(6);
    expect(result.progress.units).toHaveLength(1);
    expect(result.progress.units[0].cornerTargets).toHaveLength(6);
  });

  it("keeps later units after a one-piece actual boundary", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const initial = solved.applyAlg(REPORTED_MISSING_EDGE_STEPS_SCRAMBLE);
    const moves = timedMoves(REPORTED_MISSING_EDGE_STEPS_SOLUTION);

    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(result.detectedSteps.map((step) => step.label)).toEqual([
      "角ES",
      "角BI",
      "角YN",
      "角QG",
      "棱ER",
      "棱GK",
      "棱CH",
      "棱IO",
    ]);
    expect(result.progress.units.map((unit) => [unit.label, unit.source]))
      .toEqual([
        ["角ES", "player"],
        ["角BI", "player"],
        ["角YN", "player"],
        ["角QG", "player"],
        ["棱ER", "player"],
        ["棱GK", "player"],
        ["棱CH", "player"],
        ["棱IO", "player"],
      ]);
    expect(result.progress.trustedThroughMoveIndex).toBe(99);
    expect(result.diagnostics).toContain(
      BLD_COMPLETED_UNRECOGNIZED_TAIL,
    );
  });

  it("keeps corner and parity units after the reported edge solve", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const initial = solved.applyAlg(REPORTED_MISSING_CORNER_STEPS_SCRAMBLE);
    const moves = timedMoves(REPORTED_MISSING_CORNER_STEPS_SOLUTION);

    expect(
      initial
        .applyAlg(REPORTED_MISSING_CORNER_STEPS_SOLUTION)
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

    expect(result.detectedSteps.map((step) => step.label)).toEqual([
      "棱RS",
      "棱CH",
      "棱NP",
      "棱XY",
      "棱KG",
      "角FG",
      "角XO",
      "角SN",
      "角YG",
      "奇偶",
    ]);
    expect(result.progress.units.map((unit) => [unit.label, unit.source]))
      .toEqual([
        ["棱RS", "player"],
        ["棱CH", "player"],
        ["棱NP", "player"],
        ["棱XY", "player"],
        ["棱KG", "player"],
        ["角FG", "player"],
        ["角XO", "player"],
        ["角SN", "player"],
        ["角YG", "player"],
        ["奇偶", "player"],
      ]);
    expect(result.progress.trustedThroughMoveIndex).toBe(
      moves.length - 1,
    );
    expect(result.diagnostics).toEqual([]);
  });

  it("keeps the complete code when keyboard double turns stay expanded", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const initial = solved.applyAlg(REPORTED_MISSING_CORNER_STEPS_SCRAMBLE);
    const expandedSolution = expandDoubleTurns(
      REPORTED_MISSING_CORNER_STEPS_SOLUTION,
    );
    const moves = timedMoves(expandedSolution, 0, 220);

    const result = analyzeBldProgress({
      initialState: initial,
      solvedState: solved,
      moves,
      durationMs: moves.at(-1)!.tMs,
      outcome: "completed",
      settings: DEFAULT_BLD_SETTINGS,
    });

    expect(result.progress.units.map((unit) => unit.label)).toEqual([
      "棱RS",
      "棱CH",
      "棱NP",
      "棱XY",
      "棱KG",
      "角FG",
      "角XO",
      "角SN",
      "角YG",
      "奇偶",
    ]);
    expect(result.progress.units.every((unit) => unit.source === "player"))
      .toBe(true);
    expect(result.detectedSteps.map((step) => step.label)).toEqual(
      result.progress.units.map((unit) => unit.label),
    );
    expect(result.detectedSteps[5].endMoveIndex).toBeLessThan(
      result.detectedSteps[6].endMoveIndex,
    );
    expect(result.diagnostics).toEqual([]);
  });

  it("keeps the complete code from the actual 91.96s record", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const initial = solved.applyAlg(REPORTED_MISSING_CORNER_STEPS_SCRAMBLE);
    const moves = timedMoves(REPORTED_91_96_ACTUAL_SOLUTION, 0, 220);

    expect(
      initial
        .applyAlg(REPORTED_91_96_ACTUAL_SOLUTION)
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

    expect(result.progress.units.map((unit) => unit.label)).toEqual([
      "棱RS",
      "棱CH",
      "棱NP",
      "棱XY",
      "角FG",
      "角XO",
      "角SN",
      "奇偶",
    ]);
    expect(result.progress.units.every((unit) => unit.source === "player"))
      .toBe(true);
    expect(result.detectedSteps.map((step) => step.label)).toEqual(
      result.progress.units.map((unit) => unit.label),
    );
    expect(result.detectedSteps[5].endMoveIndex).toBeLessThan(
      result.detectedSteps[6].endMoveIndex,
    );
    expect(result.diagnostics).toEqual([]);
  });

  it("recognizes the reported edge solve across every orientation of its buffers", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const initial = solved.applyAlg(REPORTED_MISSING_CORNER_STEPS_SCRAMBLE);
    const moves = timedMoves(REPORTED_MISSING_CORNER_STEPS_SOLUTION);
    const settingsCases: BldSettings[] = [
      ...CUBE_COLORS.flatMap((up) =>
        validFrontColors(up).map((front) => ({
          ...structuredClone(DEFAULT_BLD_SETTINGS),
          orientation: { up, front },
        })),
      ),
      ...(["UF", "FU"] as const satisfies readonly EdgeBufferSticker[]).map((edgeBuffer) => ({
        ...structuredClone(DEFAULT_BLD_SETTINGS),
        edgeBuffer,
      })),
      ...(["UFR", "FRU", "RUF"] as const satisfies readonly CornerBufferSticker[]).map((cornerBuffer) => ({
        ...structuredClone(DEFAULT_BLD_SETTINGS),
        cornerBuffer,
      })),
    ];

    for (const settings of settingsCases) {
      const result = analyzeBldProgress({
        initialState: initial,
        solvedState: solved,
        moves,
        durationMs: moves.at(-1)!.tMs,
        outcome: "completed",
        settings,
      });

      expect.soft(
        result.progress.units.every((unit) => unit.source === "player"),
        JSON.stringify({
          edgeBuffer: settings.edgeBuffer,
          cornerBuffer: settings.cornerBuffer,
          orientation: settings.orientation,
        }),
      ).toBe(true);
      expect.soft(result.progress.trustedThroughMoveIndex).toBe(
        moves.length - 1,
      );
      expect.soft(result.diagnostics).toEqual([]);
    }
  });

  it("keeps every player unit after the reported WN edge step", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const initial = solved.applyAlg(REPORTED_SINGLE_EDGE_STEP_SCRAMBLE);
    const moves = timedMoves(REPORTED_SINGLE_EDGE_STEP_SOLUTION);
    const generatedUnits = createBldCodeUnitsFromSolveCode(
      encodeBldState(initial, DEFAULT_BLD_SETTINGS),
    ).units;

    expect(
      initial
        .applyAlg(REPORTED_SINGLE_EDGE_STEP_SOLUTION)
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

    expect(result.detectedSteps.map((step) => step.label)).toEqual([
      "棱WN",
      "棱FR",
      "棱GK",
      "棱TY",
      "棱NP",
      "棱DJ",
      "角ZE",
      "角GS",
      "角PH",
    ]);
    expect(result.progress.units).toHaveLength(generatedUnits.length);
    expect(result.progress.units.every((unit) => unit.source === "player"))
      .toBe(true);
    expect(result.progress.trustedThroughMoveIndex).toBe(
      moves.length - 1,
    );
    expect(result.diagnostics).toEqual([]);
  });

});
