import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_BLD_SETTINGS,
} from "../settings/appSettings";
import type { BldSolveRecord } from "../types/records";
import { BldReplayCode } from "./BldReplayCode";
import { ReplayPage } from "./ReplayPage";
import { ReplayStepList } from "./ReplayStepList";
import { ReplayTimeline } from "./ReplayTimeline";
import type {
  ReplayController,
  ReplayState,
} from "./replayController";

function bldRecord(): BldSolveRecord {
  return {
    id: "bld",
    method: "bld",
    outcome: "dnf",
    analysisVersion: 2,
    input: {
      mode: "keyboard",
      source: "keyboard",
      timingSource: "host",
      droppedPacketCount: 0,
    },
    scramble: "R",
    solutionAlg: "R'",
    inspectionMs: 1000,
    resultTimeMs: 2000,
    durationMs: 1000,
    pauseDurationMs: 0,
    pauseThresholdMs: 600,
    totalInspectMs: 0,
    totalExecuteMs: 1000,
    totalSessionMs: 1000,
    timingEstimateVersion: 1,
    pauses: [],
    moves: [{ index: 0, move: "R'", tMs: 1000 }],
    steps: [],
    bld: {
      version: 3,
      settings: structuredClone(DEFAULT_BLD_SETTINGS),
      scrambleFilter: "manual",
      progress: {
        version: 1,
        trustedThroughMoveIndex: 0,
        units: [
          {
            id: "player-1",
            kind: "edge-cycle",
            label: "棱ULRU",
            edgeTargets: ["UL", "RU"],
            cornerTargets: [],
            source: "player",
            stepId: "bld-1",
          },
          {
            id: "inferred-1",
            kind: "corner-cycle",
            label: "角URBDRF",
            edgeTargets: [],
            cornerTargets: ["URB", "DRF"],
            source: "inferred",
          },
        ],
      },
    },
    diagnostics: [],
    completedAt: "2026-07-30T00:00:00.000Z",
  };
}

describe("BLD replay panels", () => {
  it("renders persisted targets with the current player letters", () => {
    const letters = structuredClone(DEFAULT_BLD_SETTINGS.letters);
    letters.edges.UL = "V";
    const html = renderToStaticMarkup(
      <BldReplayCode
        record={bldRecord()}
        settings={{ ...structuredClone(DEFAULT_BLD_SETTINGS), letters }}
        hoverSettings={DEFAULT_APP_SETTINGS.display.bldCodeHover}
      />,
    );

    expect(html).not.toContain("推荐 code");
    expect(html).toContain("玩家复原 code");
    expect(html).toContain("棱VH，已完成");
    expect(html).toContain("角GX，推导补全");
    expect(html).not.toContain("ULRU");
    expect(html).not.toContain("URBDRF");
    expect(html).toContain("is-player");
    expect(html).toContain("is-inferred");
    expect(html).not.toContain('title="已完成"');
    expect(html).not.toContain('title="推导补全"');
    expect(html).toContain("玩家复原序列");
    expect(html).toContain("readOnly");
    expect(html).toContain("R&#x27;");
  });

  it("shows the persisted completion time for a BLD record", () => {
    const html = renderToStaticMarkup(
      <ReplayPage
        record={bldRecord()}
        settings={structuredClone(DEFAULT_APP_SETTINGS)}
        onClose={() => {}}
        onReanalyze={() => {}}
        reanalysisMessage="重新分析完成并已保存"
      />,
    );

    expect(html).toContain("完成时间");
    expect(html).toContain("总时间");
    expect(html).toContain("2026");
    expect(html).toContain('id="replay-scramble-label">打乱</span>');
    expect(html).toContain('aria-label="复制打乱序列"');
    expect(html).toContain('class="replay-scramble-copy"');
    expect(html).toContain('class="replay-close"');
    expect(html).toContain('aria-label="关闭复盘"');
    expect(html).toContain("<svg");
    expect(html).toContain(">重新分析</button>");
    expect(html).toContain("重新分析完成并已保存");
    expect(html).toContain('class="replay-bld-analysis-actions"');
  });

  it("disables the BLD reanalysis button while it is running", () => {
    const html = renderToStaticMarkup(
      <ReplayPage
        record={bldRecord()}
        settings={structuredClone(DEFAULT_APP_SETTINGS)}
        onClose={() => {}}
        onReanalyze={() => {}}
        reanalyzing
      />,
    );

    expect(html).toContain("正在重新分析…");
    expect(html).toContain("disabled");
  });

  it("shows observation outside the BLD replay timeline", () => {
    const record = bldRecord();
    record.inspectionMs = 12_000;
    record.durationMs = 2_500;
    record.steps = [
      {
        id: "bld-1",
        kind: "bld-edge-cycle",
        label: "棱ULRU",
        startMoveIndex: 0,
        endMoveIndex: 0,
        startMs: 0,
        endMs: 2_500,
        durationMs: 2_500,
        inspectMs: 0,
        executeMs: 2_500,
        moveCount: 1,
        skipped: false,
        completion: "completed",
      },
    ];
    const state: ReplayState = {
      playing: false,
      finished: false,
      speed: 1,
      currentTimeMs: 0,
      currentMoveIndex: -1,
      durationMs: 2_500,
      recordedDurationMs: 2_500,
      currentStepIndex: 0,
    };

    const html = renderToStaticMarkup(
      <ReplayStepList
        record={record}
        state={state}
        controller={{} as ReplayController}
        bldLetters={DEFAULT_BLD_SETTINGS.letters}
      />,
    );
    const timelineHtml = renderToStaticMarkup(
      <ReplayTimeline
        record={record}
        state={state}
        controller={{} as ReplayController}
      />,
    );
    const observationRow = html.match(
      /<tr class="is-observation">([\s\S]*?)<\/tr>/,
    )?.[1];

    expect(html).toContain("累计");
    expect(html).toContain("棱CH");
    expect(html).not.toContain("棱ULRU");
    expect(html).toContain("14.50s");
    expect(observationRow).toBeDefined();
    expect(observationRow).toContain('<th scope="row">观察</th>');
    expect(observationRow).toContain("<td>12.00s</td>");
    expect(observationRow).not.toContain("<button");
    expect(observationRow?.match(/<td><\/td>/g)).toHaveLength(5);
    expect(timelineHtml).not.toContain("观察");
    expect(timelineHtml).toContain("left:0%");
    expect(record.steps[0]?.startMs).toBe(0);
  });

  it("does not render a persisted error step for a completed BLD record", () => {
    const record = bldRecord();
    record.outcome = "completed";
    record.steps = [
      {
        id: "bld-error",
        kind: "bld-error",
        label: "错误",
        startMoveIndex: 0,
        endMoveIndex: 0,
        startMs: 0,
        endMs: 1_000,
        durationMs: 1_000,
        inspectMs: 0,
        executeMs: 1_000,
        moveCount: 1,
        skipped: false,
        completion: "incomplete",
      },
    ];
    const state: ReplayState = {
      playing: false,
      finished: true,
      speed: 1,
      currentTimeMs: 1_000,
      currentMoveIndex: 0,
      durationMs: 1_000,
      recordedDurationMs: 1_000,
      currentStepIndex: 0,
    };

    const html = renderToStaticMarkup(
      <ReplayStepList
        record={record}
        state={state}
        controller={{} as ReplayController}
      />,
    );

    expect(html).not.toContain("错误");
  });
});
