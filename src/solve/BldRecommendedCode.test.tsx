import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_APP_SETTINGS } from "../settings/appSettings";
import { SettingsDialog } from "../settings/SettingsDialog";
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
    solveCode: {
      version: 1,
      scheme: "chichu",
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

  it("renders the requested settings select and options", () => {
    const html = renderToStaticMarkup(
      <SettingsDialog
        settings={structuredClone(DEFAULT_APP_SETTINGS)}
        onCancel={() => {}}
        onSave={async () => {}}
      />,
    );

    expect(html).toContain("推荐code关闭时间");
    expect(html).toContain("打乱完成");
    expect(html).toContain("结束观察");
    expect(html).toContain("不关闭");
  });
});
