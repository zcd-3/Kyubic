import { describe, expect, it } from "vitest";
import {
  calculateCorrection,
  simplifyMoves,
} from "./correctionCalculator";

describe("correctionCalculator", () => {
  it("simplifies adjacent moves before calculating the inverse", () => {
    expect(simplifyMoves(["R", "R"])).toEqual(["R2"]);
    expect(simplifyMoves(["R", "R", "R"])).toEqual(["R'"]);
    expect(simplifyMoves(["M", "M", "M"])).toEqual(["M'"]);
    expect(simplifyMoves(["S'", "S'", "S'"])).toEqual(["S"]);
    expect(simplifyMoves(["E", "E", "E"])).toEqual(["E'"]);
    expect(calculateCorrection(["R", "U"])).toEqual(["U'", "R'"]);
  });

  it("recognizes a fully cancelled deviation", () => {
    expect(simplifyMoves(["F", "F'"])).toEqual([]);
    expect(calculateCorrection([])).toEqual([]);
  });
});
