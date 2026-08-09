import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { codeToHardCode } from "../bld/bldAlgorithmNotation";
import { DEFAULT_BLD_SETTINGS } from "../settings/appSettings";
import { FormulaLibraryDialog } from "./FormulaLibraryDialog";
import { MnemonicLibraryDialog } from "./MnemonicLibraryDialog";

describe("BLD library dialogs", () => {
  it("prefills a formula quick-add request and exposes transfer actions", () => {
    const formula = {
      version: 1 as const,
      type: "corner" as const,
      buffer: DEFAULT_BLD_SETTINGS.cornerBuffer,
      hardCode: codeToHardCode("corner", "AB", DEFAULT_BLD_SETTINGS),
      algorithm: "TEST FORMULA",
      commutator: "[R, U]",
      memoryLevel: 0,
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
    expect(html).toContain("导出");
    expect(html).toContain('<option value="corner" selected="">角</option>');
    expect(html).toContain('value="AB"');
    expect(html).toContain("TEST FORMULA");
    expect(html).not.toContain(">查询</button>");
  });

  it("prefills a mnemonic quick-add request", () => {
    const html = renderToStaticMarkup(
      <MnemonicLibraryDialog
        entries={[{ version: 1, code: "CD", word: "测试联想词", memoryLevel: 0 }]}
        prefill="CD"
        onSave={vi.fn()}
        onImport={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(html).toContain("联想词库");
    expect(html).toContain("导入");
    expect(html).toContain("导出");
    expect(html).toContain('value="CD"');
    expect(html).toContain("测试联想词");
    expect(html).not.toContain(">查询</button>");
  });
});
