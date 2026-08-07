# Kyubey CSS 约束

本文档记录 Kyubey `0.1.0` 当前界面的 CSS 约束。它描述已经落在源码中的设计规则，
不是未来改版计划。样式的唯一运行时入口是
[`src/styles/global.css`](../src/styles/global.css)。字体文件保存在
[`src/assets/fonts/`](../src/assets/fonts/README.md)，构建和运行时都不依赖外部字体服务。

## 1. 总体方向

界面采用接近 Notion 的低对比、内容优先风格：

- 使用暖白背景、深灰正文和低透明度边框，不使用纯黑大面积描边；
- 控件默认保持轻量，交互状态通过浅色背景、文字颜色或细状态线表达；
- 除错误、打乱进度和 BLD 来源标记外，不使用高饱和色块；
- 信息密度可以较高，但标题、正文、辅助信息必须通过字号、字重和颜色形成层级；
- 图标按钮优先使用内联 SVG，不使用 Unicode 符号冒充图标。

## 2. 字体

### 2.1 字体资源

项目只使用以下本地变量字体及字重范围：

| 字体 | 字重 | 用途 |
|---|---|---|
| Inter | 100–900，当前使用 400–700 | 所有普通拉丁文字、数字和 UI |
| Noto Sans SC | 100–900，当前使用 400–700 | 中文字形回退 |
| Roboto Mono | 100–700，当前使用 400–600 | 打乱与玩家复原序列 |

禁止重新引入 JetBrains Mono、Cascadia Mono 或组件私有的其他字体。
禁止在 `index.html` 或 CSS 中引用 Google Fonts、jsDelivr 等运行时字体 URL。

### 2.2 字体变量

```css
--font-sans: "Inter", "Noto Sans SC Variable", "Segoe UI", sans-serif;
--font-sequence: "Roboto Mono", "Noto Sans SC Variable", monospace;
```

默认继承 `--font-sans`。Inter 没有中文字形时，由本地 Noto Sans SC 分片渲染中文。
新增或更新字体时必须同时提交字体文件、许可证和
[`src/assets/fonts/README.md`](../src/assets/fonts/README.md) 中的来源说明。

`--font-sequence` 只能用于以下内容：

1. 当前打乱和纠错序列：`.scramble-display`；
2. 复盘页已完成的打乱：`.replay-scramble`；
3. BLD 玩家复原序列文本框：`.bld-player-sequence-text`。

推荐 code、BLD 阶段 code、复盘动作按钮、表格、计时器和分析候选都必须使用
`--font-sans`。新增组件没有明确例外时不得指定 `font-family`。

### 2.3 数字

计时器、历史时间、复盘元数据和表格数字继续使用 Inter；需要纵向对齐时添加：

```css
font-variant-numeric: tabular-nums;
```

不要为了数字对齐把整个表格切换为等宽字体。

## 3. 颜色与尺寸 token

新增样式优先复用 `:root` token，不直接复制颜色值。

| Token | 当前值 | 用途 |
|---|---|---|
| `--absolute-bg` | `#f9f9f7` | 页面、弹窗和复盘背景 |
| `--absolute-fg` | `#2d2d2b` | 正文与主要图标 |
| `--absolute-muted` | `rgb(45 45 43 / 62%)` | 标签、说明和次要状态 |
| `--absolute-border` | `rgb(45 45 43 / 12%)` | 分隔线和普通控件边框 |
| `--absolute-hover` | `rgb(45 45 43 / 6%)` | 中性 hover、汇总行背景 |
| `--absolute-accent` | `#cc7d5e` | 当前项、焦点和主交互 |
| `--absolute-accent-soft` | `rgb(204 125 94 / 14%)` | 当前项浅背景 |
| `--danger` | `#a33b32` | DNF、删除和错误 |
| `--success` | `#397a55` | 成功与连接状态 |
| `--scramble-completed` | `#27936a` | 已完成打乱 token |
| `--scramble-pending` | `#e7bc3d` | 待确认打乱 token |
| `--scramble-correction` | `#b53d31` | 纠错序列 |
| `--sidebar-width` | `260px` | 默认历史侧栏宽度 |
| `--header-height` | `64px` | 顶部工具栏基准高度 |
| `--cube-size` | `160px` | 主页面和复盘魔方尺寸 |
| `--radius` | `6px` | 普通控件圆角 |

组件确需新语义颜色时，先在 `:root` 增加命名 token；不要以组件名称加一批重复色值。

## 4. 页面骨架与间距

- `body` 最小宽度为 `860px`，当前版本不提供手机布局；
- `.app-shell` 使用“历史侧栏 + 主内容”的两列 Grid；
- `.app-header` 高度以 `64px` 为基准，保持 sticky 和单像素底边框；
- `.solve-workspace` 默认内边距为 `36px 48px 52px`，主要纵向间距为 `18px`；
- 普通内容宽度优先限制在 `720px`，复盘内容外层最大宽度为 `860px`；
- 同一控件内部常用 `4–8px` 间距，相邻内容组使用 `12–20px`，不要随意引入新的
  大间距尺度。

圆角按层级使用：

- 小型按钮、标签、表格交互：`3–4px`；
- 普通输入框、选择器和状态块：`var(--radius)`，即 `6px`；
- 复盘主窗口等大型容器：`8px`。

## 5. 控件与交互

- `button`、`input`、`select` 继承全局字体；
- 普通按钮使用透明背景、`--absolute-border` 边框和轻量 hover；
- 禁用态统一使用 `opacity: 0.45` 和 `cursor: not-allowed`；
- 键盘焦点必须保留 `2px` 的 `--absolute-accent` outline；
- 纯图标按钮必须提供 `aria-label` 和 `title`；
- 删除、DNF 等危险操作使用 `--danger`，不能复用主强调色。

不要只用颜色表达状态。文本标签、`aria-label` 或可见图例至少保留一种。

## 6. 打乱与 BLD

### 6.1 打乱序列

- `.scramble-display` 使用 Roboto Mono，允许 token 换行但不拆开单个 token；
- 默认字号为 `clamp(0.9rem, 1.4vw, 1.08rem)`，行高 `1.6`；
- 复盘打开时的新打乱使用 `font-weight: 600`，为复盘窗口保留清晰的上方区域；
- BLD 新打乱在现有字号基础上增加 `2px`，但不得通过继续放大 Next 按钮抢占层级。

### 6.2 BLD 推荐 code

- 文案统一写作“推荐 code”，不再使用“生成 code”作为界面标题；
- 容器宽度为 `min(520px, 92vw)`；
- 棱、角 code 使用 Inter，并设置 `white-space: nowrap`；
- code 超出可用宽度时横向滚动，不在一组 code 中间强制换行；
- Next 与筛选标签字号一致，为 `calc(0.7rem + 2px)`，点击区域最小高度仍为 `30px`。

### 6.3 BLD 阶段来源

BLD 玩家阶段和 DNF 推导阶段使用统一的中性浅灰背景。来源差异只用左侧 `2px` 状态线
和文字说明表达：

- 玩家完成：低饱和绿色状态线；
- 推导补全：低饱和黄色状态线。

禁止恢复为整块绿底、黄底或彩色描边。阶段 code 和说明文字使用 Inter/Noto Sans SC。

## 7. 复盘页面

- 普通复盘窗口顶部为 `calc(var(--header-height) + 78px)`；
- 下一局是 BLD 时顶部为 `calc(var(--header-height) + 210px)`，必须给筛选、Next 和推荐
  code 留出空间；
- 已完成打乱必须显示“打乱序列”标签；正文使用 Roboto Mono、`0.9rem`、字重 `500`；
- 打乱复制按钮使用 `16px` 内联 SVG，按钮点击区域为 `26px × 26px`，复制后提供可访问的
  状态反馈；
- 阶段表和时间轴主要宽度为 `720px`，横向不足时由表格容器滚动；
- 当前阶段使用浅强调背景，完成和跳过阶段降低文字对比度，错误阶段使用浅危险色背景。

## 8. 表格与信息层级

- 表头使用 `--absolute-muted`、较小字号和 `font-weight: 500`；
- 数值列右对齐并启用 `tabular-nums`；
- 普通正文默认字重 400，汇总行和关键值最多提升到 500 或 600；
- 不使用 700 字重突出普通打乱、阶段或元数据；
- 行 hover 只使用 `--absolute-hover`，不增加布局位移或粗边框。

## 9. 可访问性与动效

- 视觉隐藏文字统一使用 `.sr-only`，不能用 `display: none` 隐藏需要被读屏读取的反馈；
- 状态更新根据需要使用 `aria-live`；
- dialog、region、table 和图标按钮保留清晰的可访问名称；
- 所有新增动效必须服从 `prefers-reduced-motion: reduce`；
- hover 不能是唯一交互反馈，焦点态和当前态必须独立可见。

## 10. 响应式边界

当前只有一个桌面收缩断点：`max-width: 1100px`。

- 历史侧栏缩小到 `220px`；
- 顶部工具栏允许换行；
- 主工作区水平内边距缩小到 `24px`；
- 复盘元数据间距缩小，但不移除字段。

新增断点前应确认无法通过 `minmax()`、`clamp()`、最大宽度或容器滚动解决。不要在
`860px` 以下新增未经完整设计的半成品移动端样式。

## 11. 修改检查清单

提交 CSS 变更前逐项确认：

1. 是否复用了现有颜色、字体、圆角和尺寸 token；
2. Roboto Mono 是否只出现在三类序列内容中；
3. 普通 UI、推荐 code 和阶段 code 是否仍使用 Inter 字体栈；
4. `index.html`、CSS 和构建产物是否不存在外部字体请求；
5. 是否避免了高饱和大色块、粗描边和过重字重；
6. 图标按钮是否使用 SVG，并提供 `aria-label`；
7. 数值表格是否对齐且不会因字体切换产生跳动；
8. BLD 下一局区域和复盘窗口是否仍不重叠；
9. `npm test`、`npm run build` 与 `git diff --check` 是否通过；
10. 涉及布局、字体或颜色时，是否在实际浏览器中完成视觉核对。
