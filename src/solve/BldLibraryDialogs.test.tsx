import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { codeToHardCode } from "../bld/bldAlgorithmNotation";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import {
  FormulaLibraryDialog,
  getFormulaCoverageCodes,
  parseFormulaBatchText,
} from "./FormulaLibraryDialog";
import {
  getBldLibraryLetters,
  getLibraryCodes,
  LibraryBrowseTable,
  LibraryCompletionProgress,
} from "./LibraryBrowseTable";
import { MnemonicLibraryDialog } from "./MnemonicLibraryDialog";
import { BldMnemonicPracticeDialog } from "./BldMnemonicPracticeDialog";

describe("BLD library dialogs", () => {
  it("exposes an explicit mnemonic-head practice switch", () => {
    const disabled = renderToStaticMarkup(
      <BldMnemonicPracticeDialog
        settings={DEFAULT_BLD_SETTINGS}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const enabled = renderToStaticMarkup(
      <BldMnemonicPracticeDialog
        settings={DEFAULT_BLD_SETTINGS}
        selection={{ edges: ["G"], corners: ["A"] }}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(disabled).toContain("启用编码头筛选");
    expect(disabled).not.toContain('type="checkbox" checked=""');
    expect(enabled).toContain('type="checkbox" checked=""');
    expect(enabled).toContain("按当前长度构造等长 code");
  });

  it("uses active edge and corner letters and excludes diagonal codes", () => {
    const edgeLetters = getBldLibraryLetters("edge", DEFAULT_BLD_SETTINGS);
    const cornerLetters = getBldLibraryLetters("corner", DEFAULT_BLD_SETTINGS);
    const edgeCodes = getLibraryCodes(edgeLetters);
    const cornerCodes = getLibraryCodes(cornerLetters);

    expect(new Set(edgeLetters).size).toBe(22);
    expect(new Set(cornerLetters).size).toBe(21);
    expect(edgeCodes).toHaveLength(22 * 21);
    expect(cornerCodes).toHaveLength(21 * 20);
    expect(edgeCodes.some((code) => code[0] === code[1])).toBe(false);
    expect(cornerCodes.some((code) => code[0] === code[1])).toBe(false);
  });

  it("builds matrix codes as column plus row", () => {
    const letters = ["A", "B", "C"];
    const html = renderToStaticMarkup(
      <LibraryBrowseTable
        label="测试资料表"
        letters={letters}
        renderCell={(code) => <input aria-label={code} />}
      />,
    );
    const firstRow = html.match(
      /<tbody><tr><th scope="row">A<\/th>(.*?)<\/tr>/,
    )?.[1];

    expect(getLibraryCodes(letters)).toEqual([
      "BA",
      "CA",
      "AB",
      "CB",
      "AC",
      "BC",
    ]);
    expect(firstRow).toContain('aria-label="BA"');
    expect(firstRow).toContain('aria-label="CA"');
    expect(firstRow!.indexOf('aria-label="BA"')).toBeLessThan(
      firstRow!.indexOf('aria-label="CA"'),
    );
  });

  it("renders completion as a progress bar and percentage", () => {
    const html = renderToStaticMarkup(
      <LibraryCompletionProgress completed={231} total={462} />,
    );

    expect(html).toContain("<progress");
    expect(html).toContain("完成度 50%");
    expect(html).toContain("50%");
  });

  it("greys diagonal cells without rendering editable content", () => {
    const html = renderToStaticMarkup(
      <LibraryBrowseTable
        label="测试资料表"
        letters={["C", "D"]}
        renderCell={(code) => <input aria-label={code} />}
      />,
    );

    expect(html.match(/class="is-diagonal"/g)).toHaveLength(2);
    expect(html).toContain('aria-label="CD"');
    expect(html).toContain('aria-label="DC"');
    expect(html).not.toContain('aria-label="CC"');
    expect(html).not.toContain('aria-label="DD"');
  });

  it("maps formula coverage through the active letter scheme", () => {
    const formula = {
      version: 1 as const,
      type: "corner" as const,
      buffer: DEFAULT_BLD_SETTINGS.cornerBuffer,
      hardCode: codeToHardCode("corner", "AB", DEFAULT_BLD_SETTINGS),
      algorithm: "TEST FORMULA",
      commutator: "[R, U]",
    };

    expect(
      getFormulaCoverageCodes(
        [formula],
        "corner",
        DEFAULT_BLD_SETTINGS,
      ),
    ).toEqual(new Set(["AB"]));
    expect(
      getFormulaCoverageCodes([formula], "edge", DEFAULT_BLD_SETTINGS),
    ).toEqual(new Set());
  });

  it("prefills a formula quick-add request and exposes transfer actions", () => {
    const formula = {
      version: 1 as const,
      type: "corner" as const,
      buffer: DEFAULT_BLD_SETTINGS.cornerBuffer,
      hardCode: codeToHardCode("corner", "AB", DEFAULT_BLD_SETTINGS),
      algorithm: "TEST FORMULA",
      commutator: "[R, U]",
    };
    const html = renderToStaticMarkup(
      <FormulaLibraryDialog
        entries={[formula]}
        settings={DEFAULT_BLD_SETTINGS}
        prefill={{ type: "corner", code: "AB" }}
        onSave={vi.fn()}
        onImport={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(html).toContain("公式库");
    expect(html).toContain("导入");
    expect(html).toContain("批量新增");
    expect(html).toContain("导出");
    expect(html).toContain('<option value="corner" selected="">角</option>');
    expect(html).toContain('value="AB"');
    expect(html).toContain("TEST FORMULA");
    expect(html).not.toContain(">查询</button>");
  });

  it("parses Excel and Markdown formula rows", () => {
    expect(parseFormulaBatchText(
      "GA\tR'  D R\nGD\tR U2 R'\u00a0",
    )).toEqual([
      { line: 1, code: "GA", algorithm: "R' D R" },
      { line: 2, code: "GD", algorithm: "R U2 R'" },
    ]);
    expect(parseFormulaBatchText(
      "| GA | R' D R |\n| -- | --- |\n| gd | R U2 R' |",
    )).toEqual([
      { line: 1, code: "GA", algorithm: "R' D R" },
      { line: 3, code: "GD", algorithm: "R U2 R'" },
    ]);
  });

  it("rejects duplicate batch formula codes with a line number", () => {
    expect(() => parseFormulaBatchText("GA\tR U\nGA\tR U2"))
      .toThrow("第 2 行包含重复编码 GA");
  });

  it("prefills a mnemonic quick-add request", () => {
    const html = renderToStaticMarkup(
      <MnemonicLibraryDialog
        entries={[{
          version: 2,
          code: "CD",
          word: "测试联想词",
          initialPronunciation: { pinyin: "ce", tone: 4 },
        }]}
        settings={DEFAULT_BLD_SETTINGS}
        prefill="CD"
        onSave={vi.fn()}
        onImport={vi.fn()}
        onReplace={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(html).toContain("联想词库");
    expect(html).toContain("导入");
    expect(html).toContain("导出");
    expect(html).toContain('value="CD"');
    expect(html).toContain("测试联想词");
    expect(html).toContain("首字拼音");
    expect(html).toContain("cè");
    expect(html).not.toContain(">查询</button>");
    expect(html).not.toContain(">浏览</button>");
  });

  it("opens the mnemonic browser directly from the top-level shortcut", () => {
    const html = renderToStaticMarkup(
      <MnemonicLibraryDialog
        entries={[]}
        settings={DEFAULT_BLD_SETTINGS}
        initialView="browse"
        onSave={vi.fn()}
        onImport={vi.fn()}
        onReplace={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(html).toContain("联想词一览");
    expect(html).toContain(">返回</button>");
    expect(html).not.toContain(">浏览</button>");
  });
});
