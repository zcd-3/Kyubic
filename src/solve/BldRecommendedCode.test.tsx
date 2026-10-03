import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_APP_SETTINGS } from "../settings/appSettings";
import { SettingsDialog } from "../settings/SettingsDialog";
import { BldLetterSchemeDialog } from "../settings/BldLetterSchemeDialog";
import { createInitialSession } from "../session/SolveSession";
import type { SolveSessionController } from "../session/solveSessionController";
import {
  BldRecommendedCode,
  shouldShowBldRecommendedCode,
} from "./BldRecommendedCode";
import { SolvePage } from "./SolvePage";

function bldSession() {
  const session = createInitialSession("ready");
  session.method = "bld";
  session.scrambleTokens = [{ notation: "R", status: "remaining" }];
  session.bld = {
    settings: structuredClone(DEFAULT_APP_SETTINGS.methods.bld),
    scrambleFilter: "manual",
    trainingCards: [],
    solveCode: {
      version: 2,
      scheme: "chichu",
      edgeTargets: ["DB", "LD"],
      cornerTargets: [],
      edges: ["M", "L"],
      corners: [],
      display: { edges: "ML", corners: "已复原" },
    },
  };
  return session;
}

describe("BLD recommended code visibility", () => {
  it("supports the three configured close times", () => {
    const session = bldSession();

    expect(
      shouldShowBldRecommendedCode(session, "scramble-complete"),
    ).toBe(true);
    session.scrambleIndex = session.scrambleTokens.length;
    session.status = "inspection";
    expect(
      shouldShowBldRecommendedCode(session, "scramble-complete"),
    ).toBe(false);
    expect(
      shouldShowBldRecommendedCode(session, "inspection-complete"),
    ).toBe(true);
    session.status = "solving";
    expect(
      shouldShowBldRecommendedCode(session, "inspection-complete"),
    ).toBe(false);
    expect(shouldShowBldRecommendedCode(session, "never")).toBe(true);
  });

  it("renders the recommended code below the cube content", () => {
    const code = bldSession().bld!.solveCode!;
    const html = renderToStaticMarkup(<BldRecommendedCode code={code} />);

    expect(html).toContain("推荐 code");
    expect(html).toContain("ML");
    expect(html).toContain("已复原");
  });

  it("keeps recommended-code hover working for a pre-update in-memory code", () => {
    const code = bldSession().bld!.solveCode!;
    Object.assign(code, { edgeTargets: undefined });
    const html = renderToStaticMarkup(
      <BldRecommendedCode
        code={code}
        bldSettings={DEFAULT_APP_SETTINGS.methods.bld}
        hoverSettings={{
          mnemonicEnabled: true,
          formulaEnabled: true,
          showFamiliarity: true,
          showAlgorithm: true,
          showCommutator: true,
        }}
        mnemonics={[
          { version: 2, code: "ML", word: "测试" },
        ]}
      />,
    );

    expect(html).toContain("allows-code-tooltip");
    expect(html).toContain("联想词：测试");
  });

  it("moves the next BLD code into the filter strip while replay is open", () => {
    const session = bldSession();
    const controller = {
      getState: () => session,
    } as SolveSessionController;
    const renderPage = (replayOpen: boolean) =>
      renderToStaticMarkup(
        <SolvePage
          controller={controller}
          settings={structuredClone(DEFAULT_APP_SETTINGS)}
          onSaveSettings={async () => {}}
          replayOpen={replayOpen}
        />,
      );

    const replayHtml = renderPage(true);
    const replayStripIndex = replayHtml.indexOf("next-scramble-strip");
    const replayCodeIndex = replayHtml.indexOf('aria-label="推荐 code"');
    const replayCubeIndex = replayHtml.indexOf('class="cube-stage"');
    expect(replayStripIndex).toBeGreaterThanOrEqual(0);
    expect(replayCodeIndex).toBeGreaterThan(replayStripIndex);
    expect(replayCodeIndex).toBeLessThan(replayCubeIndex);

    const solveHtml = renderPage(false);
    expect(solveHtml.indexOf('aria-label="推荐 code"')).toBeGreaterThan(
      solveHtml.indexOf('class="cube-stage"'),
    );
  });

  it("keeps code below the cube after scrambling when its close time allows it", () => {
    const session = bldSession();
    session.scrambleIndex = session.scrambleTokens.length;
    session.status = "inspection";
    const controller = {
      getState: () => session,
    } as SolveSessionController;
    const settings = structuredClone(DEFAULT_APP_SETTINGS);
    settings.display.bldRecommendedCodeCloseTime = "inspection-complete";

    const html = renderToStaticMarkup(
      <SolvePage
        controller={controller}
        settings={settings}
        onSaveSettings={async () => {}}
      />,
    );

    expect(html.indexOf('aria-label="推荐 code"')).toBeGreaterThan(
      html.indexOf('class="cube-stage"'),
    );
  });

  it("renders display and BLD encoding settings", () => {
    const html = renderToStaticMarkup(
      <SettingsDialog
        settings={structuredClone(DEFAULT_APP_SETTINGS)}
        onCancel={() => {}}
        onSave={async () => {}}
      />,
    );

    expect(html).toContain("显示 Manual 打乱按钮");
    expect(html).toContain("彳亍编码(默认)");
    expect(html).toContain("修改");
    expect(html).toContain("重置");
    expect(html).toContain("推荐 code 关闭时间");
    expect(html).toContain("联想词悬停显示");
    expect(html).toContain("公式悬停显示");
    expect(html).toContain("显示公式");
    expect(html).toContain("显示交换子");
    expect(html).toContain("显示熟悉度");
    expect(html).not.toContain("显示评分");
    expect(html).not.toContain("按照公式记忆水平推荐");
    expect(html).not.toContain("按照联想词记忆水平推荐");
    expect(html).not.toContain("FSRS 参数");
    expect(html).toContain("打乱完成");
    expect(html).toContain("结束观察");
    expect(html).toContain("不关闭");
  });

  it("renders BLD length and Random / Adaptive controls", () => {
    const session = bldSession();
    const html = renderToStaticMarkup(
      <SolvePage
        controller={{ getState: () => session } as SolveSessionController}
        settings={structuredClone(DEFAULT_APP_SETTINGS)}
        onSaveSettings={async () => {}}
      />,
    );

    expect(html.indexOf("筛选")).toBeLessThan(html.indexOf("code 长度"));
    expect(html).toContain("code 长度 ≤");
    expect(html).toContain("13（不限制）");
    expect(html).toContain('aria-label="BLD 推荐模式"');
    expect(html).toContain('<option value="random" selected="">Random</option>');
    expect(html).toContain('<option value="adaptive">Adaptive</option>');
    expect(html).not.toContain('<option value="0"');
    expect(html).not.toContain("不超过 14");
  });

  it("renders exact BLD length while mnemonic-head practice is enabled", () => {
    const session = bldSession();
    session.bldMnemonicPractice = { edges: ["G"], corners: ["A"] };
    const html = renderToStaticMarkup(
      <SolvePage
        controller={{ getState: () => session } as SolveSessionController}
        settings={structuredClone(DEFAULT_APP_SETTINGS)}
        onSaveSettings={async () => {}}
      />,
    );

    expect(html).toContain("code 长度 =");
    expect(html).toContain('<option value="13" selected="">13</option>');
    expect(html).not.toContain("13（不限制）");
  });

  it("limits corner-only exact practice to length 5", () => {
    const session = bldSession();
    session.bldFilter = "edges-solved";
    session.bldCodeLengthLimit = 5;
    session.bldMnemonicPractice = { edges: ["G"], corners: ["A"] };
    const html = renderToStaticMarkup(
      <SolvePage
        controller={{ getState: () => session } as SolveSessionController}
        settings={structuredClone(DEFAULT_APP_SETTINGS)}
        onSaveSettings={async () => {}}
      />,
    );

    expect(html).toContain('<option value="5" selected="">5</option>');
    expect(html).not.toContain('<option value="6"');
  });

  it("shows Manual only when enabled and keeps libraries between Reset and Settings", () => {
    const session = bldSession();
    const controller = {
      getState: () => session,
    } as SolveSessionController;
    const renderPage = (manualScrambleButton: boolean) => {
      const settings = structuredClone(DEFAULT_APP_SETTINGS);
      settings.display.manualScrambleButton = manualScrambleButton;
      return renderToStaticMarkup(
        <SolvePage
          controller={controller}
          settings={settings}
          onSaveSettings={async () => {}}
        />,
      );
    };

    expect(renderPage(false)).not.toContain("Manual 打乱");
    const html = renderPage(true);
    expect(html).toContain("Manual 打乱");
    const reset = html.indexOf('class="reset-button"');
    const formulas = html.indexOf(">公式库</button>");
    const mnemonics = html.indexOf(">联想词库</button>");
    const mnemonicBrowser = html.indexOf('aria-label="浏览联想词库"');
    const settings = html.indexOf('class="toolbar-button settings-button"');
    expect(reset).toBeLessThan(formulas);
    expect(formulas).toBeLessThan(mnemonics);
    expect(mnemonics).toBeLessThan(mnemonicBrowser);
    expect(mnemonicBrowser).toBeLessThan(settings);
    expect(html.slice(mnemonicBrowser, settings)).toContain("<svg");
  });

  it("renders all edge and corner letter inputs with Save disabled", () => {
    const html = renderToStaticMarkup(
      <BldLetterSchemeDialog
        letters={structuredClone(DEFAULT_APP_SETTINGS.methods.bld.letters)}
        edgeBuffer="UF"
        cornerBuffer="UFR"
        onCancel={() => {}}
        onSave={() => {}}
      />,
    );

    expect(html.match(/aria-label="棱 /g)).toHaveLength(22);
    expect(html.match(/aria-label="角 /g)).toHaveLength(21);
    expect(html).not.toContain('aria-label="棱 UF"');
    expect(html).not.toContain('aria-label="棱 FU"');
    expect(html).not.toContain('aria-label="角 UFR"');
    expect(html).not.toContain('aria-label="角 FRU"');
    expect(html).not.toContain('aria-label="角 RUF"');
    expect(html).toContain('<button type="submit" class="is-primary" disabled="">保存');
  });
});
