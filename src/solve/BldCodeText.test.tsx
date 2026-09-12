import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FormulaEntryV1 } from "../bld/bldLibraryTypes";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import { BldCodeText } from "./BldCodeText";

const hoverSettings = {
  mnemonicEnabled: true,
  formulaEnabled: true,
  showFamiliarity: true,
  showAlgorithm: true,
  showCommutator: true,
};

const formula: FormulaEntryV1 = {
  version: 1,
  type: "edge",
  buffer: "UF",
  hardCode: ["UR", "UL"],
  algorithm: "M' U2 M U2",
  commutator: "[M', U2]",
};

describe("BldCodeText", () => {
  it("renders the solved label as ordinary text", () => {
    const html = renderToStaticMarkup(
      <BldCodeText
        type="edge"
        letters={[]}
        targets={[]}
        settings={DEFAULT_BLD_SETTINGS}
        hoverSettings={hoverSettings}
      />,
    );

    expect(html).toContain('class="bld-code-solved">已复原</span>');
  });

  it("keeps the original pair and shows both split-formula quick adds", () => {
    const html = renderToStaticMarkup(
      <BldCodeText
        type="edge"
        letters={["G", "C"]}
        targets={["UR", "UL"]}
        settings={DEFAULT_BLD_SETTINGS}
        hoverSettings={hoverSettings}
      />,
    );

    expect(html).toContain('class="bld-code-token has-tooltip" tabindex="0"');
    expect(html).toContain(">GC<span");
    expect(html).toContain("新增联想词");
    expect(html).toContain("新增公式（GE）");
    expect(html).toContain("新增公式（EC）");
    expect(html.match(/新增公式（/g)).toHaveLength(2);
    expect(html).toContain('role="tooltip"');
    expect(html).toContain("tabindex=\"0\"");
  });

  it("shows saved content without empty-source buttons", () => {
    const html = renderToStaticMarkup(
      <BldCodeText
        type="edge"
        letters={["G", "C"]}
        targets={["UR", "UL"]}
        settings={DEFAULT_BLD_SETTINGS}
        hoverSettings={hoverSettings}
        formulas={[formula]}
        mnemonics={[
          { version: 2, code: "GC", word: "果茶" },
        ]}
      />,
    );

    expect(html).toContain("联想词：果茶");
    expect(html).toContain("公式（GC）：");
    expect(html).toContain("交换子（GC）：");
    expect(html).not.toContain("新增联想词");
    expect(html).not.toContain("新增公式");
  });

  it("renders independent familiarity without hover rating controls", () => {
    const html = renderToStaticMarkup(
      <BldCodeText
        type="edge"
        letters={["G", "C"]}
        targets={["UR", "UL"]}
        settings={DEFAULT_BLD_SETTINGS}
        hoverSettings={hoverSettings}
        formulas={[formula]}
        mnemonics={[{ version: 2, code: "GC", word: "果茶" }]}
        knowledgeCards={[{
          version: 1,
          id: "mnemonic:GC",
          itemType: "mnemonic",
          itemKey: "GC",
          familiarity: 0.625,
          exposureCount: 2,
          issueCount: 0,
          lastSeenAt: 1,
          lastIssueAt: null,
        }]}
      />,
    );

    expect(html).toContain("联想词熟悉度：63%");
    expect(html).toContain("公式（GC）熟悉度：0%");
    expect(html).not.toContain(">正常</button>");
    expect(html).not.toContain(">有点卡</button>");
    expect(html).not.toContain(">忘了 / 不会</button>");
  });

  it("can hide familiarity while keeping library content", () => {
    const html = renderToStaticMarkup(
      <BldCodeText
        type="edge"
        letters={["G", "C"]}
        targets={["UR", "UL"]}
        settings={DEFAULT_BLD_SETTINGS}
        hoverSettings={{ ...hoverSettings, showFamiliarity: false }}
        formulas={[formula]}
        mnemonics={[{ version: 2, code: "GC", word: "果茶" }]}
      />,
    );

    expect(html).toContain("联想词：果茶");
    expect(html).not.toContain("熟悉度：");
    expect(html).not.toContain(">有点卡</button>");
  });

  it("does not offer a formula for a current buffer target", () => {
    const html = renderToStaticMarkup(
      <BldCodeText
        type="edge"
        letters={["A", "G"]}
        targets={["UF", "UR"]}
        settings={DEFAULT_BLD_SETTINGS}
        hoverSettings={hoverSettings}
      />,
    );

    expect(html).toContain("新增联想词");
    expect(html).not.toContain("新增公式");
  });

  it("ignores a malformed stored formula instead of crashing", () => {
    const html = renderToStaticMarkup(
      <BldCodeText
        type="edge"
        letters={["G", "C"]}
        targets={["UR", "UL"]}
        settings={DEFAULT_BLD_SETTINGS}
        hoverSettings={hoverSettings}
        formulas={[{ type: "edge", buffer: "UF" } as FormulaEntryV1]}
      />,
    );

    expect(html).toContain("新增公式（GE）");
    expect(html).toContain("新增公式（EC）");
  });

  it("shows one filled split formula and one independently missing formula", () => {
    const html = renderToStaticMarkup(
      <BldCodeText
        type="edge"
        letters={["G", "C"]}
        targets={["UR", "UL"]}
        settings={DEFAULT_BLD_SETTINGS}
        hoverSettings={hoverSettings}
        formulas={[{
          ...formula,
          hardCode: ["UR", "UB"],
        }]}
      />,
    );

    expect(html).toContain("公式（GE）：");
    expect(html).toContain("交换子（GE）：");
    expect(html).toContain("新增公式（EC）");
    expect(html).not.toContain("新增公式（GE）");
  });

  it("uses the active corner letters for split formula labels", () => {
    const settings = structuredClone(DEFAULT_BLD_SETTINGS);
    settings.letters.corners.UBL = "Y";
    settings.letters.corners.DRF = "A";
    const html = renderToStaticMarkup(
      <BldCodeText
        type="corner"
        letters={["Y", "A"]}
        targets={["UBL", "DRF"]}
        settings={settings}
        hoverSettings={hoverSettings}
      />,
    );

    expect(html).toContain(">YA<span");
    expect(html).toContain("新增公式（YG）");
    expect(html).toContain("新增公式（GA）");
  });
});
