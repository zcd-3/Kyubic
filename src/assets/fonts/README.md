# 本地字体资源

Kyubic 将运行时字体保存在本目录，由 Vite 随应用一起构建。页面不需要访问 Google Fonts、
jsDelivr 或其他字体 CDN。

## 文件来源

| 字体 | 本地内容 | 来源版本 | 许可证 |
|---|---|---|---|
| Inter | `inter-latin-wght-normal.woff2` | Fontsource `5.3.0` variable Latin | `OFL-Inter.txt` |
| Noto Sans SC | `noto-sans-sc/wght.css` 与 `noto-sans-sc/files/` | `@fontsource-variable/noto-sans-sc@5.3.0` | `noto-sans-sc/LICENSE` |
| Roboto Mono | `roboto-mono-latin-wght-normal.woff2` | Fontsource `5.3.0` variable Latin | `OFL-Roboto-Mono.txt` |

Inter 和 Roboto Mono 只需要 Latin 字形。Noto Sans SC 采用带 `unicode-range` 的中文变量字体
分片，浏览器只加载当前页面实际使用的分片，但所有分片都已保存在仓库和构建产物中。

## 运行时接入

- `src/styles/global.css` 直接声明本地 Inter 和 Roboto Mono `@font-face`；
- `src/styles/global.css` 导入 `noto-sans-sc/wght.css`；
- 所有 `url(...)` 都是相对本地路径，Vite 会生成带 hash 的离线字体资产。

更新字体时必须同步更新字体文件、许可证、来源版本和 CSS 声明，并确认生产构建中不存在
远程字体 URL。
