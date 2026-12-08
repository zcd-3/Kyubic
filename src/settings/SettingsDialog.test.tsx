import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SettingsDialog } from "./SettingsDialog";
import { DEFAULT_APP_SETTINGS } from "./appSettings";

describe("SettingsDialog", () => {
  it("renders floating positions and blocks a same-piece draft", () => {
    const settings = structuredClone(DEFAULT_APP_SETTINGS);
    settings.methods.bld.edgeBuffer = "BU";

    const html = renderToStaticMarkup(
      <SettingsDialog
        settings={settings}
        onCancel={vi.fn()}
        onSave={vi.fn()}
      />,
    );

    expect(html).toContain("棱叠加位");
    expect(html).toContain("角叠加位");
    expect(html).toContain("Adaptive 权重");
    expect(html.indexOf("公式 50%")).toBeLessThan(
      html.indexOf("联想词 50%"),
    );
    expect(html).not.toContain('dir="rtl"');
    expect(html).toContain("陀螺仪跟随");
    expect(html).toContain("本地数据");
    expect(html).toContain("导出备份");
    expect(html).toContain("导入备份");
    expect(html).not.toContain("WebDAV");
    expect(html).toContain("棱叠加位不能与棱缓冲块属于同一个块");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>保存<\/button>/);
  });
});
