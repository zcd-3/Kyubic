import { Alg } from "cubing/alg";
import { puzzles } from "cubing/puzzles";
import { describe, expect, it } from "vitest";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import {
  codeToHardCode,
  createFormulaEntry,
  formulaToCommutator,
} from "./bldAlgorithmNotation";
import { encodeBldState } from "./bldEncoder";

async function codeFor(
  type: "edge" | "corner",
  commutator: string,
): Promise<string> {
  const kpuzzle = await puzzles["3x3x3"].kpuzzle();
  const state = kpuzzle.defaultPattern().applyAlg(
    Alg.fromString(commutator).invert(),
  );
  const code = encodeBldState(state, DEFAULT_BLD_SETTINGS);
  return (type === "edge" ? code.edges : code.corners).join("");
}

describe("BLD algorithm notation", () => {
  it("recognizes direct and setup commutator expansions", () => {
    expect(
      formulaToCommutator(
        [...Alg.fromString("[R, U]").expand().experimentalLeafMoves()]
          .map((move) => move.toString()),
      ),
    ).toBe("[R, U]");
    expect(
      formulaToCommutator(
        [...Alg.fromString("[F: [R, U]]").expand().experimentalLeafMoves()]
          .map((move) => move.toString()),
      ),
    ).toBe("[F: [R, U]]");
  });

  it("fills an expanded formula from a corner commutator", async () => {
    const commutator = "[R U R', D]";
    const entry = await createFormulaEntry({
      type: "corner",
      code: await codeFor("corner", commutator),
      algorithm: "",
      commutator,
      settings: structuredClone(DEFAULT_BLD_SETTINGS),
    });

    expect(entry.algorithm).toBe(Alg.fromString(commutator).expand().toString());
    expect(entry.commutator).toBe(commutator);
    expect(entry.memoryLevel).toBe(0);
  });

  it("recognizes an expanded edge formula and validates its code", async () => {
    const commutator = "[M', U2]";
    const algorithm = Alg.fromString(commutator).expand().toString();
    const code = await codeFor("edge", commutator);
    const entry = await createFormulaEntry({
      type: "edge",
      code,
      algorithm,
      commutator: "",
      settings: structuredClone(DEFAULT_BLD_SETTINGS),
    });

    expect(entry.commutator).toBe(commutator);
    await expect(
      createFormulaEntry({
        type: "edge",
        code: [...code].reverse().join(""),
        algorithm,
        commutator: "",
        settings: structuredClone(DEFAULT_BLD_SETTINGS),
      }),
    ).rejects.toThrow(/编码不匹配/);
  });

  it("rejects formula and commutator text with different cube effects", async () => {
    await expect(
      createFormulaEntry({
        type: "corner",
        code: await codeFor("corner", "[R U R', D]"),
        algorithm: Alg.fromString("[R U R', D]").expand().toString(),
        commutator: "[M', U2]",
        settings: structuredClone(DEFAULT_BLD_SETTINGS),
      }),
    ).rejects.toThrow(/不等价/);
  });

  it("maps the current letters back to stable targets", () => {
    const settings = structuredClone(DEFAULT_BLD_SETTINGS);
    settings.letters.edges.UR = "V";
    expect(codeToHardCode("edge", "VC", settings)).toEqual(["UR", "UL"]);
  });
});
