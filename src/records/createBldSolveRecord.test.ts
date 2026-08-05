import { describe, expect, it } from "vitest";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import { createInitialSession } from "../session/SolveSession";
import type { BldProgressAnalysisResult } from "../bld/bldProgressTypes";
import { createBldSolveRecord } from "./createBldSolveRecord";

describe("createBldSolveRecord", () => {
  it("uses the CFOP table timing fields with Inspect as step pause time", () => {
    const session = createInitialSession("ready");
    session.method = "bld";
    session.scramble = "R";
    session.durationMs = 1100;
    session.solveMoves = [
      { index: 0, move: "R", tMs: 0 },
      { index: 1, move: "U", tMs: 100 },
      { index: 2, move: "R'", tMs: 1000 },
      { index: 3, move: "U'", tMs: 1100 },
    ];
    session.bld = {
      settings: structuredClone(DEFAULT_BLD_SETTINGS),
      solveCode: {
        version: 1,
        scheme: "chichu",
        edges: ["C", "H"],
        corners: ["G", "H"],
        display: { edges: "CH", corners: "GH" },
      },
      scrambleFilter: "manual",
    };
    const analysis: BldProgressAnalysisResult = {
      detectedSteps: [
        {
          id: "bld-1",
          kind: "bld-edge-cycle",
          label: "棱CH",
          edgeTargets: ["C", "H"],
          cornerTargets: [],
          startMoveIndex: 0,
          endMoveIndex: 1,
          startMs: 0,
          endMs: 100,
        },
        {
          id: "bld-2",
          kind: "bld-corner-cycle",
          label: "角GH",
          edgeTargets: [],
          cornerTargets: ["G", "H"],
          startMoveIndex: 2,
          endMoveIndex: 3,
          startMs: 100,
          endMs: 1100,
        },
      ],
      progress: {
        version: 1,
        units: [],
        trustedThroughMoveIndex: 3,
      },
      diagnostics: [],
    };

    const record = createBldSolveRecord(
      session,
      analysis,
      "completed",
    );

    expect(record.steps).toMatchObject([
      {
        label: "棱CH",
        durationMs: 100,
        inspectMs: 0,
        executeMs: 100,
      },
      {
        label: "角GH",
        durationMs: 1000,
        inspectMs: 720,
        executeMs: 280,
      },
    ]);
    expect(record.totalInspectMs).toBe(720);
    expect(record.totalExecuteMs).toBe(380);
    expect(
      record.steps.reduce((total, step) => total + step.durationMs, 0),
    ).toBe(record.durationMs);
    expect(
      record.steps.every(
        (step) =>
          step.executeMs === step.durationMs - step.inspectMs,
      ),
    ).toBe(true);
  });
});
