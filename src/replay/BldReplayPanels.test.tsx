import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_BLD_SETTINGS,
} from "../settings/appSettings";
import type { BldSolveRecord } from "../types/records";
import { BldReplayCode } from "./BldReplayCode";
import { BldKnowledgeFeedbackPanel } from "./BldKnowledgeFeedbackPanel";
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
      trainingCards: [
        {
          id: "mnemonic:VH",
          itemType: "mnemonic",
          itemKey: "VH",
          displayCode: "VH",
          hasMaterial: false,
        },
        {
          id: "formula:edge|UF|UL|RU",
          itemType: "formula",
          itemKey: "edge|UF|UL|RU",
          displayCode: "VH",
          hasMaterial: false,
        },
      ],
      progress: {
        version: 1,
        trustedThroughMoveIndex: 0,
        mnemonicUnits: [
          {
            id: "mnemonic-1",
            kind: "corner-cycle",
            label: "角FQ",
            edgeTargets: [],
            cornerTargets: ["BLU", "LBD"],
            source: "player",
          },
        ],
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
    expect(html).not.toContain("FQ");
    expect(html).toContain("is-player");
    expect(html).toContain("is-inferred");
    expect(html).not.toContain('title="已完成"');
    expect(html).not.toContain('title="推导补全"');
    expect(html).toContain("玩家复原序列");
    expect(html).toContain("readOnly");
    expect(html).toContain("R&#x27;");
    expect(html).not.toContain("绿色：玩家已完成");
    expect(html).not.toContain("黄色：DNF 后推导补全");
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

  it("shows DNF feedback only for the newly completed replay under actual code", () => {
    const record = bldRecord();
    record.bld.trainingCards![0].hasMaterial = true;
    const html = renderToStaticMarkup(
      <ReplayPage
        record={record}
        settings={structuredClone(DEFAULT_APP_SETTINGS)}
        onClose={() => {}}
        showKnowledgeFeedback
        knowledgeIssues={[]}
        onOpenFormulaLibrary={() => {}}
        onOpenMnemonicLibrary={() => {}}
        onKnowledgeIssuesChange={() => {}}
      />,
    );

    expect(html).toContain('aria-label="本局反馈"');
    expect(html).toContain(">联想</span>");
    expect(html).toContain(">公式</span>");
    expect(html).not.toContain("已收录");
    expect(html).not.toContain("未填写内容");
    expect(html).not.toContain('aria-label="新增联想 VH"');
    expect(html).toContain('aria-label="新增公式 VH"');
    expect(html).not.toContain("其他或不确定");
    expect(html).toContain("补充错误公式");
    expect(html.indexOf('aria-label="本局反馈"')).toBeGreaterThan(
      html.indexOf("玩家复原 code"),
    );
    expect(html.indexOf('aria-label="本局反馈"')).toBeLessThan(
      html.indexOf("玩家复原序列"),
    );

    const historyHtml = renderToStaticMarkup(
      <ReplayPage
        record={record}
        settings={structuredClone(DEFAULT_APP_SETTINGS)}
        onClose={() => {}}
      />,
    );
    expect(historyHtml).not.toContain('aria-label="本局反馈"');
  });

  it("shows mnemonic words directly after feedback codes without a tooltip", () => {
    const record = bldRecord();
    record.bld.trainingCards![0] = {
      id: "mnemonic:AB",
      itemType: "mnemonic",
      itemKey: "AB",
      displayCode: "AB",
      hasMaterial: true,
    };
    const html = renderToStaticMarkup(
      <BldKnowledgeFeedbackPanel
        record={record}
        formulas={[]}
        mnemonics={[{ version: 2, code: "AB", word: "苹果" }]}
        issues={[]}
        onIssuesChange={() => {}}
      />,
    );

    expect(html).toContain('<strong>AB</strong><span class="bld-feedback-mnemonic-word">苹果</span>');
    expect(html).not.toContain('role="tooltip"');
    expect(html).not.toContain("has-tooltip");
    expect(html).toContain('aria-label="AB 评分"');
  });

  it("opens completed feedback immediately without an extra click", () => {
    const record = bldRecord();
    record.outcome = "completed";
    const html = renderToStaticMarkup(
      <ReplayPage
        record={record}
        settings={structuredClone(DEFAULT_APP_SETTINGS)}
        onClose={() => {}}
        showKnowledgeFeedback
        knowledgeIssues={[
          { cardId: "mnemonic:VH", feedback: "hesitated" },
          {
            cardId: "formula:edge|UF|UL|RU",
            feedback: "forgotten",
          },
        ]}
        onKnowledgeIssuesChange={() => {}}
      />,
    );

    expect(html).toContain("<h4>复盘</h4>");
    expect(html).toContain("联想");
    expect(html).toContain("公式");
    expect(html).toContain('class="is-hesitated is-selected"');
    expect(html).toContain('class="is-forgotten is-selected"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).not.toContain("完成评分");
    expect(html).not.toContain("没有问题");
    expect(html).not.toContain("本局有问题？");
    expect(html).not.toContain("补充错误公式");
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
