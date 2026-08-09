import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FormulaEntryV1 } from "../bld/bldLibraryTypes";
import { BldCodeText } from "./BldCodeText";

const hoverSettings = {
  mnemonicEnabled: true,
  formulaEnabled: true,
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
  memoryLevel: 0,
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
          { version: 1, code: "GC", word: "果茶", memoryLevel: 0 },
        ]}
      />,
    );

    expect(html).toContain("联想词：果茶");
    expect(html).toContain("公式：");
    expect(html).toContain("交换子：");
    expect(html).not.toContain("新增联想词");
    expect(html).not.toContain("新增公式");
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
