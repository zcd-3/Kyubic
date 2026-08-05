import { describe, expect, it } from "vitest";
import { createBldCodeUnitsFromSolveCode } from "./bldCodeUnits";

describe("BLD code units", () => {
  it("pairs edge and corner targets and keeps their stable order", () => {
    const result = createBldCodeUnitsFromSolveCode({
      edges: ["C", "H", "A", "B"],
      corners: ["G", "H"],
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.units).toMatchObject([
      {
        id: "inferred-1",
        kind: "edge-cycle",
        label: "棱CH",
        edgeTargets: ["C", "H"],
        source: "inferred",
      },
      {
        id: "inferred-2",
        kind: "edge-cycle",
        label: "棱AB",
        edgeTargets: ["A", "B"],
        source: "inferred",
      },
      {
        id: "inferred-3",
        kind: "corner-cycle",
        label: "角GH",
        cornerTargets: ["G", "H"],
        source: "inferred",
      },
    ]);
  });

  it("combines matching odd tails into one parity unit", () => {
    const result = createBldCodeUnitsFromSolveCode({
      edges: ["C", "H", "A"],
      corners: ["G"],
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.units).toMatchObject([
      { kind: "edge-cycle", label: "棱CH" },
      {
        kind: "parity",
        label: "奇偶",
        edgeTargets: ["A"],
        cornerTargets: ["G"],
      },
    ]);
  });

  it("reports a single-orbit odd tail without inventing parity", () => {
    const result = createBldCodeUnitsFromSolveCode({
      edges: ["C", "H", "A"],
      corners: [],
    });

    expect(result.diagnostics).toEqual([
      "bld-code-parity-mismatch",
    ]);
    expect(result.units).toMatchObject([
      { kind: "edge-cycle", label: "棱CH" },
    ]);
  });
});
