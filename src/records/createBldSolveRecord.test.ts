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
    const bldSettings = structuredClone(DEFAULT_BLD_SETTINGS);
    bldSettings.letters.edges.UL = "V";
    session.bld = {
      settings: bldSettings,
      solveCode: {
        version: 2,
        scheme: "chichu",
        edgeTargets: ["UL", "RU"],
        cornerTargets: ["URB", "BUR"],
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
          label: "棱VH",
          edgeTargets: ["V", "H"],
          cornerTargets: [],
          startMoveIndex: 0,
          endMoveIndex: 1,
          startMs: 0,
          endMs: 100,
        },
        {
          id: "bld-2",
          kind: "bld-corner-cycle",
          label: "角GX",
          edgeTargets: [],
          cornerTargets: ["G", "X"],
          startMoveIndex: 2,
          endMoveIndex: 3,
          startMs: 100,
          endMs: 1100,
        },
      ],
      progress: {
        version: 1,
        units: [
          {
            id: "player-1",
            kind: "edge-cycle",
            label: "棱VH",
            edgeTargets: ["V", "H"],
            cornerTargets: [],
            source: "player",
            stepId: "bld-1",
          },
          {
            id: "player-2",
            kind: "corner-cycle",
            label: "角GX",
            edgeTargets: [],
            cornerTargets: ["G", "X"],
            source: "player",
            stepId: "bld-2",
          },
        ],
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
        label: "棱ULRU",
        durationMs: 100,
        inspectMs: 0,
        executeMs: 100,
      },
      {
        label: "角URBDRF",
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
    expect(record.bld).not.toHaveProperty("solveCode");
    expect(record.bld?.progress.units).toMatchObject([
      { edgeTargets: ["UL", "RU"] },
      { cornerTargets: ["URB", "DRF"] },
    ]);
  });
});
