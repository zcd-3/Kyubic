import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FormulaEntryV1 } from "../bld/bldLibraryTypes";
import { BldCodeText } from "./BldCodeText";

const hoverSettings = {
  mnemonicEnabled: true,
  formulaEnabled: true,
  showFamiliarity: true,
  showRating: true,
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
        buffer="UF"
        hoverSettings={hoverSettings}
      />,
    );

    expect(html).toContain('class="bld-code-solved">已复原</span>');
  });

  it("shows both quick-add buttons when formula and mnemonic are missing", () => {
    const html = renderToStaticMarkup(
      <BldCodeText
        type="edge"
        letters={["G", "C"]}
        targets={["UR", "UL"]}
        buffer="UF"
        hoverSettings={hoverSettings}
      />,
    );

    expect(html).toContain("GC");
    expect(html).toContain("新增联想词");
    expect(html).toContain("新增公式");
    expect(html).toContain('role="tooltip"');
    expect(html).toContain("tabindex=\"0\"");
  });

  it("shows saved content without empty-source buttons", () => {
    const html = renderToStaticMarkup(
      <BldCodeText
        type="edge"
        letters={["G", "C"]}
        targets={["UR", "UL"]}
        buffer="UF"
        hoverSettings={hoverSettings}
        formulas={[formula]}
        mnemonics={[
          { version: 1, code: "GC", word: "果茶" },
        ]}
      />,
    );

    expect(html).toContain("联想词：果茶");
    expect(html).toContain("公式：");
    expect(html).toContain("交换子：");
    expect(html).not.toContain("新增联想词");
    expect(html).not.toContain("新增公式");
  });

  it("renders independent formula and mnemonic familiarity ratings", () => {
    const html = renderToStaticMarkup(
      <BldCodeText
        type="edge"
        letters={["G", "C"]}
        targets={["UR", "UL"]}
        buffer="UF"
        hoverSettings={hoverSettings}
        formulas={[formula]}
        mnemonics={[{ version: 1, code: "GC", word: "果茶" }]}
        onReview={async () => {
          throw new Error("静态渲染不应调用评分");
        }}
      />,
    );

    expect(html).toContain("联想词熟悉度：0%");
    expect(html).toContain("公式熟悉度：0%");
    expect(html.match(/>忘记<\/button>/g)).toHaveLength(2);
    expect(html.match(/>简单<\/button>/g)).toHaveLength(2);
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(8);
  });

  it("can hide familiarity without hiding rating controls", () => {
    const html = renderToStaticMarkup(
      <BldCodeText
        type="edge"
        letters={["G", "C"]}
        targets={["UR", "UL"]}
        buffer="UF"
        hoverSettings={{ ...hoverSettings, showFamiliarity: false }}
        formulas={[formula]}
        mnemonics={[{ version: 1, code: "GC", word: "果茶" }]}
        onReview={async () => {
          throw new Error("静态渲染不应调用评分");
        }}
      />,
    );

    expect(html).toContain("联想词：果茶");
    expect(html).not.toContain("熟悉度：");
    expect(html.match(/>忘记<\/button>/g)).toHaveLength(2);
  });

  it("can hide rating controls without hiding familiarity", () => {
    const html = renderToStaticMarkup(
      <BldCodeText
        type="edge"
        letters={["G", "C"]}
        targets={["UR", "UL"]}
        buffer="UF"
        hoverSettings={{ ...hoverSettings, showRating: false }}
        formulas={[formula]}
        mnemonics={[{ version: 1, code: "GC", word: "果茶" }]}
        onReview={async () => {
          throw new Error("静态渲染不应调用评分");
        }}
      />,
    );

    expect(html).toContain("联想词熟悉度：0%");
    expect(html).toContain("公式熟悉度：0%");
    expect(html).not.toContain(">忘记</button>");
    expect(html).not.toContain("评分：");
  });

  it("does not offer a formula for a current buffer target", () => {
    const html = renderToStaticMarkup(
      <BldCodeText
        type="edge"
        letters={["A", "G"]}
        targets={["UF", "UR"]}
        buffer="UF"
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
        buffer="UF"
        hoverSettings={hoverSettings}
        formulas={[{ type: "edge", buffer: "UF" } as FormulaEntryV1]}
      />,
    );

    expect(html).toContain("新增公式");
  });
});
