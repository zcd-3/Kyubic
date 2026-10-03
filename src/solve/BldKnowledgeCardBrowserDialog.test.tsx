import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createBldKnowledgeCard } from "../bld/bldMemory";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import { BldKnowledgeCardBrowserDialog } from "./BldKnowledgeCardBrowserDialog";

describe("BldKnowledgeCardBrowserDialog", () => {
  it("shows formula memory as square tiles without an all option", () => {
    const formula = {
      ...createBldKnowledgeCard("formula", "edge|UF|UR|UB"),
      familiarity: 0.75,
      exposureCount: 4,
      issueCount: 1,
      lastSeenAt: Date.UTC(2026, 8, 20),
    };
    const mnemonic = {
      ...createBldKnowledgeCard("mnemonic", "AB"),
      familiarity: 0.25,
      exposureCount: 2,
      lastSeenAt: Date.UTC(2026, 8, 19),
    };

    const html = renderToStaticMarkup(
      <BldKnowledgeCardBrowserDialog
        cards={[formula, mnemonic]}
        settings={DEFAULT_BLD_SETTINGS}
        onCancel={vi.fn()}
      />,
    );

    expect(html).toContain("共 1 张卡片");
    expect(html).not.toContain('value="all"');
    expect(html).toContain('class="knowledge-card-tile"');
    expect(html).toContain("height:75%");
    expect(html).toContain("75%");
    expect(html).not.toContain("25%");
    expect(html).not.toContain("<table");
  });

  it("explains when no memory cards exist", () => {
    const html = renderToStaticMarkup(
      <BldKnowledgeCardBrowserDialog
        cards={[]}
        settings={DEFAULT_BLD_SETTINGS}
        onCancel={vi.fn()}
      />,
    );

    expect(html).toContain("还没有记忆记录");
  });
});
