# 第三阶段：连续会话、本地历史与 Notion 风格界面改造计划

> 计划基线：`main` 分支，提交 `2e4784f`，2026-07-29 当前工作区。
> 当前工作区包含尚未提交的 Phase 2 代码；Phase 3 实现必须在这些现有改动上继续，
> 不得回退、覆盖或重新实现已经完成的蓝牙、CFOP、时间轴与相机逻辑。

## 1. 阶段目标

第三阶段把 Cube Pulse 从“一局结束后切换到独立回放页”的演示流程，改造成可以连续
完成多局、持久保存记录、随时查看历史回放的本地应用。

本阶段必须完成：

1. 合并 `ready` 与 `scrambling`，让 `ready` 直接表示“已准备目标打乱并接收打乱动作”。
2. 删除正常流程中的 `finished`；solved 被确认后立即回到 `ready`。
3. 首次启动、Reset 和每局完成后都自动生成新的 random 打乱。
4. manual 打乱只作为显式调试入口，只有玩家主动提交时才替换当前目标打乱。
5. 使用 IndexedDB 本地保存完整 `SolveRecord`，刷新后仍可恢复。
6. 左侧历史表持久挂载，并在所有会话状态下保持可见。
7. 玩家点击历史记录的“回放”时，在当前应用壳内打开对应复盘子窗口。
8. 新纪录成功保存后自动打开该纪录的复盘子窗口。
9. 复盘打开期间，底层 `ready` 会话继续活动；进入 `inspection` 时自动关闭复盘。
10. 全站从现有 Neo-Brutalism/混合样式改为 Notion 风格。
11. 全站 UI 字体使用微软雅黑，主题色使用 Codex App 的 Absolutely 主题色板。
12. 删除 Logo、品牌块、装饰性图形和不必要文案。
13. 顶部栏集中提供复原模式、键盘/蓝牙输入、蓝牙连接、manual 打乱和“连接 AI”入口。
14. 解题与复盘的 3D 魔方线性宽高缩小到当前上限的 25%，并保持屏幕主区域居中。
15. 复盘按“打乱字符串 → 魔方 → 进度条 → 七阶段 table → 预留文本窗口”的顺序布局。

本阶段不实现：

- AI 连接、AI 分析或文本生成；“连接 AI”只保留禁用入口。
- 云同步、账号、多设备同步、导入导出或历史删除。
- Roux、盲拧分析；仍只允许 CFOP。
- 新的回放时间算法；继续复用 `ReplayController` 和真实时间映射。
- 新的蓝牙协议或设备型号。
- 服务端数据库、React Router 或独立浏览器窗口。

---

## 2. 当前实现基线与必须替换的行为

| 当前行为 | 现有位置 | Phase 3 目标 |
|---|---|---|
| `ready` 不接收转动，`beginScramble()` 切到 `scrambling` | [`solveSessionController.ts`](../src/session/solveSessionController.ts#L172) | `ready` 直接接收并校验打乱动作 |
| 输入守卫只接受 `scrambling/correcting/inspection/solving` | [`solveSessionController.ts`](../src/session/solveSessionController.ts#L533) | 改为 `ready/correcting/inspection/solving` |
| 纠错完成回到 `scrambling` | [`solveSessionController.ts`](../src/session/solveSessionController.ts#L326) | 纠错完成回到 `ready` |
| solved 后先进入 `finished`，等待动画再回调 | [`solveSessionController.ts`](../src/session/solveSessionController.ts#L353) | 记录快照后立即回到 `ready` 并生成下一条 random |
| App 用 `"solve" \| "replay"` 整页切换 | [`App.tsx`](../src/app/App.tsx#L11) | 固定 App Shell，Replay 是子窗口 |
| 完成回调只保存一个 `currentRecord` | [`App.tsx`](../src/app/App.tsx#L13) | 加载完整历史，并用 record id 选择复盘 |
| `NoopSolveRepository` 不保存数据 | [`NoopSolveRepository.ts`](../src/records/NoopSolveRepository.ts#L4) | IndexedDB `LocalSolveRepository` |
| `SolveRecord.createdAt` 表示创建记录的时间 | [`records.ts`](../src/types/records.ts#L45) | 明确为 `completedAt`，表示本局完成时间 |
| 解题魔方上限 610px，复盘魔方上限 640px | [`global.css`](../src/styles/global.css#L1561) | 上限分别约 152px、160px |
| 全局 CSS 有多轮叠加和末尾覆盖 | [`global.css`](../src/styles/global.css) | 一次性整理为单一 Phase 3 样式层 |

Phase 2 已有的 CFOP 七阶段、pause、Inspect/Execute、蓝牙设备时间、动作合并、相机旋转
和真实时间回放全部视为稳定底座。Phase 3 只改变它们的生命周期、持久化方式和呈现。

---

## 3. 新状态机

### 3.1 状态定义

```ts
export type SessionStatus =
  | "ready"
  | "correcting"
  | "inspection"
  | "solving";
```

删除：

```ts
"scrambling"
"finished"
```

`ready` 不再表示“等待玩家点击生成”，而表示：

- 当前会话不在计时；
- 系统正在生成目标打乱，或已经持有一条目标打乱；
- 目标打乱就绪时可以接收并校验玩家的打乱动作；
- 玩家仍可调整复原方法、输入方式或显式提交 manual 打乱；
- Replay 子窗口可以挂载，但不得接管或停止当前输入 adapter。

随机打乱的异步过程不是新的会话状态，使用正交字段表达：

```ts
export type ScrambleSource = "random" | "manual";

export type ScrambleLoadState =
  | "generating"
  | "ready"
  | "error";

export interface SolveSession {
  status: SessionStatus;
  scrambleSource: ScrambleSource;
  scrambleLoadState: ScrambleLoadState;
  // 保留 Phase 2 其他字段
}
```

当 `scrambleLoadState !== "ready"` 时忽略魔方动作，避免生成期间误把动作写进旧打乱。

### 3.2 状态流

```text
应用启动
  → ready / generating
  → ready / random ready
      ├─ 打乱偏差 → correcting ──抵消完成──→ ready
      ├─ 打乱完成 → inspection
      └─ 玩家提交 manual → ready / manual ready

inspection
  → 第一转 → solving

solving
  → solved
  → 立即 ready / generating
  → 保存刚完成的记录
  → 生成下一条 random
  → 保存成功后自动打开刚完成的 Replay 子窗口
```

这里的“立即回到 ready”指 solved 被逻辑状态确认后同步更新会话状态，不再等待最后一转
动画，也不经过可观察的 `finished`。记录持久化和下一条 random 生成可以并行进行。

### 3.3 `ready` 内的配置守卫

因为 `ready` 现在也包含“玩家正在执行打乱”，不能再用
`session.status === "ready"` 作为所有配置按钮的唯一启用条件。

新增统一判断：

```ts
function canConfigureSession(session: SolveSession): boolean {
  return (
    session.status === "ready" &&
    session.scrambleLoadState !== "generating" &&
    session.scrambleIndex === 0 &&
    session.deviationMoves.length === 0
  );
}
```

以下操作只在 `canConfigureSession === true` 时可用：

- 切换键盘/蓝牙输入；
- 切换复原方法；
- 提交 manual 打乱；
- 主动重生成 random 打乱。

一旦玩家已经执行目标打乱的一部分，不能中途换输入源或目标字符串；必须先 Reset。

### 3.4 random 与 manual 的优先级

1. 应用初始化后自动请求 random。
2. Reset 清空本局并自动请求新的 random。
3. 每局完成后无条件恢复 random，不延续上一局 manual 选择。
4. manual 只由顶部栏按钮打开的对话框触发。
5. manual 提交成功后替换当前 random，并将 `scrambleSource` 设为 `"manual"`。
6. manual 对话框取消时不修改当前打乱。
7. 每次异步生成带递增 `requestId`；旧 random Promise 晚返回时不得覆盖更新后的 manual
   或新的 random。
8. random 生成失败时保留 `ready/error`，显示一条简短错误和“重试”；不得复用已经完成
   的上一局打乱。

现有 `CubingScrambleGenerator` 和 `ManualScrambleGenerator` 继续负责生成与解析；不要把
格式校验复制到 React 组件。

---

## 4. solved、保存与下一局的顺序

solved 被确认后按以下顺序执行：

1. 使用当前会话和最终 CFOP analysis 创建不可变 `SolveRecord`。
2. 给记录写入 `completedAt = new Date().toISOString()`。
3. 同步清理本局计时、动作、CFOP tracker、逻辑魔方和实时播放器。
4. 同步发布新的 `ready/generating` 状态。
5. 异步请求下一条 random。
6. 异步执行 `repository.save(record)`。
7. 保存成功后把记录插入历史列表首位，并将其设为当前 Replay 记录。
8. 保存失败时保留内存中的待保存记录，显示“记录保存失败 / 重试”，不得把失败记录
   伪装为已经持久化。

`onFinish` 改名为能表达真实时机的回调，例如：

```ts
export interface SolveSessionEvents {
  onRecordSaved(record: SolveRecord): void;
  onRecordSaveFailed(record: SolveRecord, error: Error): void;
}
```

controller 仍负责“何时构成一条完整记录”，App 负责“哪条历史记录正在显示”。不要让
`ReplayWindow` 直接调用 repository。

原来的 `FINISH_ANIMATION_DELAY_MS` 不再控制页面切换。若它仍被其他实时动画测试使用，
可以保留动画常量；若只服务旧 `finished` 流程则删除相应 timer 和测试。

---

## 5. 本地记录持久化

### 5.1 存储选择

新增：

```text
src/records/LocalSolveRepository.ts
```

使用浏览器原生 IndexedDB：

```text
database: cube-pulse
version: 1
object store: solve-records
keyPath: id
index: completedAt
```

选择 IndexedDB 的原因：

- `SolveRecord` 包含 moves、steps、pauses 和 diagnostics，不适合作为不断增长的
  localStorage 字符串；
- 可以按 id 读取单条记录；
- 可以按完成时间倒序恢复历史；
- structured clone 能保留完整嵌套对象。

现有 Moyu MAC 缓存继续独立保存在 localStorage；记录仓储不得读取或保存完整 MAC。

### 5.2 Repository 行为

保留当前接口：

```ts
export interface SolveRepository {
  save(record: SolveRecord): Promise<void>;
  getById(id: string): Promise<SolveRecord | null>;
  list(): Promise<SolveRecord[]>;
}
```

具体要求：

- `save()` 使用 id 覆盖写，重试不会产生重复记录；
- `getById()` 对不存在的 id 返回 `null`；
- `list()` 按 `completedAt` 从新到旧排序；
- 所有读取结果返回独立对象，不允许 UI 修改仓储内对象；
- 数据库打开、事务失败和无效记录都转换为可显示的 `Error`；
- 一条损坏记录不能阻止其余有效历史加载；
- App 卸载期间迟到的异步结果不得再更新 React state。

### 5.3 完成时间与兼容

`SolveRecord` 将：

```ts
createdAt: string;
```

替换为：

```ts
completedAt: string;
```

读取层兼容可能存在的开发期旧对象：

```ts
completedAt = record.completedAt ?? record.createdAt;
```

兼容逻辑只放在 repository 的反序列化边界，React 和 Replay 统一只读取
`completedAt`。

---

## 6. App Shell、历史侧边栏与 Replay 子窗口

### 6.1 App 所有权

删除 `AppView = "solve" | "replay"`。`App` 固定渲染：

```text
App
├─ HistorySidebar
└─ MainShell
   ├─ TopBar
   ├─ SolvePage
   └─ ReplayWindow（按 selectedRecord 条件挂载）
```

`App` 持有：

```ts
records: SolveRecord[];
selectedRecord: SolveRecord | null;
historyState: "loading" | "ready" | "error";
pendingSave: SolveRecord | null;
```

controller、repository、键盘 adapter 和蓝牙 adapter 都不得因为 Replay 打开/关闭而重建。

### 6.2 历史记录 table

左侧栏使用真正的 `<table>`，列为：

| 复原时间 | 模式 | 操作 |
|---|---|---|
| `12.34s` | `CFOP` | `回放` |

规则：

- “复原时间”读取 `durationMs`；
- “模式”读取 `method`，当前显示 `CFOP`；
- 输入方式不占用主列，可在回放详情中显示键盘或蓝牙；
- 新纪录保存成功后插入第一行；
- 刷新后从 IndexedDB 恢复同样顺序；
- 空历史只显示一行简短“暂无记录”，不显示教学文案；
- 表体自身滚动，顶部栏和主工作区不跟随历史长度移动；
- sidebar 在 `ready/correcting/inspection/solving` 全部保持挂载和可见；
- Replay 按钮只在 `ready` 或 `correcting` 可用，计时期间保持可见但禁用，避免覆盖
  inspection/solving 主画面。

### 6.3 Replay 子窗口

原 `ReplayPage` 改为 `ReplayWindow`：

- 挂载在 `MainShell` 内，不使用 Router、不替换 `SolvePage`；
- 使用 `role="dialog"`、`aria-modal="false"` 的非模态子窗口；
- 打开 Replay 不调用 `controller.reset()`；
- 打开 Replay 不停止键盘或蓝牙输入；
- 点击关闭只清空 `selectedRecord`；
- 点击另一条历史记录时销毁旧 `ReplayController`，用新记录构建一个新实例；
- 新纪录保存成功后自动选择该纪录；
- 会话状态从 `ready/correcting` 进入 `inspection` 时同步关闭并销毁 Replay；
- `inspection` 或 `solving` 中不能重新打开 Replay。

Replay 保持打开时，玩家仍可以依据顶部目标字符串完成下一局打乱。回放控件只控制
`ReplayController`，实体魔方/键盘动作只进入 `SolveSessionController`，两条输入路径
不得交叉。

---

## 7. 顶部栏

顶部栏不显示 Logo、缩写、品牌名、副标题或装饰图标，只保留功能控件：

```text
[模式：CFOP] [输入：键盘 / 蓝牙] [蓝牙连接状态/连接] [Manual 打乱] [连接 AI]
```

要求：

- `MethodSelect` 继续显示 CFOP；Roux、盲拧显示但 disabled。
- `InputModeSelect` 提供键盘和蓝牙。
- 选择蓝牙时在同一顶部栏区域显示连接状态与连接按钮，不再占用正文卡片。
- MAC 输入仍使用 Phase 2 的安全 modal 和验证流程。
- “Manual 打乱”打开 `ManualScrambleDialog`，不在页面常驻输入框。
- “连接 AI”设置为 `disabled` 和 `aria-disabled="true"`，不注册空 click handler。
- Reset 若保留，使用纯文字并放在同一工具区；Reset 后自动生成新的 random。
- 控件标签使用必要的短中文，不显示 `SESSION READY`、`LOCAL SESSION`、
  `REAL-TIME SOLVE LAB` 等装饰性文案。

---

## 8. Notion 风格视觉规范

### 8.1 字体

```css
:root {
  font-family:
    "Microsoft YaHei",
    "微软雅黑",
    "Segoe UI",
    sans-serif;
}
```

算法字符串和数字默认也使用微软雅黑；只有确实需要等宽对齐的内部调试信息才允许使用
等宽字体。正式页面不再使用 Georgia、Cascadia Code 作为视觉主题字体。

### 8.2 Absolutely 颜色

以用户提供的 Codex App 内置 **Absolutely** 浅色主题色表为唯一颜色参照，基础色值
固定为：

| 用途 | 色值 |
|---|---|
| 强调色 | `#CC7D5E` |
| 背景 | `#F9F9F7` |
| 前景 | `#2D2D2B` |

```css
:root {
  --absolute-accent: #cc7d5e;
  --absolute-bg: #f9f9f7;
  --absolute-fg: #2d2d2b;

  --absolute-sidebar: var(--absolute-bg);
  --absolute-surface: var(--absolute-bg);
  --absolute-hover:
    color-mix(in srgb, var(--absolute-fg) 6%, transparent);
  --absolute-border:
    color-mix(in srgb, var(--absolute-fg) 12%, transparent);
  --absolute-text-muted:
    color-mix(
      in srgb,
      var(--absolute-fg) 62%,
      var(--absolute-bg)
    );
  --absolute-accent-soft:
    color-mix(in srgb, var(--absolute-accent) 14%, transparent);
  --absolute-focus: var(--absolute-accent);
}
```

sidebar、surface、hover、border、muted text 和 accent soft 必须由上述三个基础色通过
变量、透明度或 `color-mix()` 派生。除错误、成功等必须满足可访问性的语义状态外，
不得再引入另一套品牌色。

不得凭印象继续使用当前 `--orange`、`--green`、`--yellow`，也不得把 Phase 2 的蓝色
token 当成 Absolutely。CSS 中的三个基础值必须与本节色表逐字一致。

### 8.3 Notion 风格约束

- 平面纯色背景和轻量 surface；
- 1px 低对比边框；
- 4px～8px 小圆角；
- 无粗黑框、错位阴影、网格背景、渐变、发光和大面积高饱和色块；
- hover 使用轻微背景变化，active 使用 accent 文字/细边框；
- 信息优先使用留白、表格和排版分组，不堆叠卡片；
- 不以颜色作为唯一状态提示；
- 保留清晰的 `:focus-visible`；
- 支持 `prefers-reduced-motion`。

### 8.4 CSS 整理

当前 [`global.css`](../src/styles/global.css) 已有多轮重复定义和末尾覆盖。Phase 3 不在
文件尾继续追加覆盖层，而是按以下顺序一次整理：

```text
tokens
base/reset
app shell
sidebar
top bar
solve workspace
replay window
dialogs
responsive
accessibility
```

删除不再使用的 brand、Neo-Brutalism、旧 replay page 和旧布局选择器。

---

## 9. 解题主区域

主区域保持视觉中心单一：

```text
目标打乱字符串

      3D 魔方

必要的状态/计时
```

目标打乱显示要求：

- 位于魔方正上方；
- 只显示算法字符串；
- 不显示“目标打乱”、序号、卡片、边框、背景、图标或装饰线；
- 不再把每个 token 画成 chip；
- `correcting` 时可以临时替换为必要的抵消字符串，但仍只显示字符串本身；
- 生成中和错误状态使用独立的简短状态文本，不能伪装成打乱字符串。

3D 魔方尺寸按当前上限的线性宽高 25% 计算：

```text
Solve:  610px → 152.5px
Replay: 640px → 160px
```

实现时可以统一为 `--cube-size: 160px`，但不得保留当前 `min-height: 450px`。魔方容器
必须在剩余主区域水平、垂直居中；鼠标相机交互继续使用 Phase 2 adapter。

只保留影响操作的信息。删除：

- Logo 和 brand mark；
- `3 × 3 × 3`；
- 介绍性 eyebrow；
- “本地会话”说明；
- 重复显示的动作数、打乱进度和帮助文案；
- 纯装饰启动方块。

必要错误、连接状态、计时和纠错提示不属于“不必要文字”，必须可读地保留。

---

## 10. Replay 布局

Replay 子窗口由上到下固定为：

```text
完成时间 / 复原时间 / 模式 / 输入方式
目标打乱字符串
3D 魔方
播放控制 + 进度条
CFOP 七阶段 table
预留文本显示窗口
```

### 10.1 完成信息

复盘顶部显示：

- `completedAt` 格式化后的本地日期与时间；
- `durationMs`；
- `method`；
- `input.mode` 或输入来源。

不显示截断 record id、`SESSION REPLAY`、`PLAYBACK VIEW`、`SECONDS` 等重复文案。

### 10.2 进度条

- 位于 3D 魔方下方；
- 继续使用 `ReplayTimeline` 的真实时间 `seekToTime()`；
- 保留 pause 区间和阶段 marker，但改为 Absolutely 色板；
- 播放/暂停、上一步、下一步和倍速与进度条放在同一区域；
- 时间轴拖动、点击动作、阶段跳转继续同步更新魔方、动作和 active step。

### 10.3 七阶段 table

把当前按钮列表改为真正的 `<table>`：

| 阶段 | Inspect | Execute | 动作 | 状态 |
|---|---:|---:|---:|---|
| Cross | 12.00s | 1.82s | 8 | 完成 |
| F2L 1 | 0.65s | 2.41s | 11 | 当前 |
| … | … | … | … | … |

交互要求：

- 普通阶段的第一列使用 `<button>`，点击后调用 `controller.seekToStep(step.id)`；
- 点击阶段先暂停，再跳到 `step.startMs`；
- skipped 行保留并显示“跳过”，按钮 disabled；
- active、completed、skipped 同时用文字和轻量样式表达；
- 数字右对齐；
- 小屏允许 table 横向滚动，不改七阶段顺序；
- 不把整个 `<tr>` 伪装成按钮，保留正确的表格与键盘语义。

### 10.4 预留文本窗口

table 下方保留一个空的语义区域，例如：

```tsx
<section className="replay-text-output" aria-label="复盘文本" />
```

本阶段：

- 设置稳定的最小高度；
- 不生成占位分析、提示词或假 AI 结果；
- 不接入“连接 AI”按钮；
- 无内容时保持空白。

---

## 11. 文件改动范围

建议新增：

```text
src/records/LocalSolveRepository.ts
src/records/LocalSolveRepository.test.ts
src/history/HistorySidebar.tsx
src/solve/ManualScrambleDialog.tsx
```

建议重命名：

```text
src/replay/ReplayPage.tsx
→ src/replay/ReplayWindow.tsx
```

重点修改：

```text
src/app/App.tsx
src/app/appView.ts                  删除
src/session/SolveSession.ts
src/session/solveSessionController.ts
src/session/solveSessionController.test.ts
src/types/session.ts
src/types/records.ts
src/records/createSolveRecord.ts
src/records/NoopSolveRepository.ts  仅测试/显式无持久化场景保留，正式入口不再使用
src/solve/SolvePage.tsx
src/solve/BluetoothConnectionPanel.tsx
src/solve/ScrambleDisplay.tsx
src/solve/StatusMessage.tsx
src/replay/ReplayTimeline.tsx
src/replay/ReplayStepList.tsx
src/styles/global.css
```

不为单个简单 type 或单个格式化函数额外拆文件。历史加载状态可以直接由 `App` 管理；
只有逻辑开始被两个以上调用方复用时再提取 hook。

---

## 12. 测试计划

### 12.1 状态机

至少覆盖：

1. `SessionStatus` 不再产生 `scrambling` 或 `finished`。
2. 初次 random 就绪后状态仍为 `ready`。
3. `ready` 能接收并推进打乱 token。
4. 打乱偏差进入 `correcting`，抵消后回到 `ready`。
5. 打乱完成后进入 `inspection`。
6. 第一转进入 `solving`。
7. solved 被确认后同步回到 `ready/generating`。
8. 完成后自动请求新的 random。
9. Reset 自动请求新的 random。
10. manual 提交替换当前 random。
11. manual 不跨 Reset 或下一局延续。
12. 迟到的 random Promise 不覆盖 manual。
13. 生成中收到的动作被忽略。
14. 已开始打乱后不能切换输入方式。
15. 保存失败不把记录加入“已保存”历史。

### 12.2 Repository

使用独立测试数据库或 `fake-indexeddb`，至少覆盖：

1. 保存后 `getById()` 返回完整 moves、steps 和 pauses。
2. `list()` 按 `completedAt` 倒序。
3. 相同 id 重试保存不重复。
4. 页面重建 repository 后仍能读取记录。
5. `createdAt` 开发期旧对象能迁移为 `completedAt`。
6. 损坏记录被隔离，其余记录仍可读取。
7. 事务失败产生可处理错误。
8. 完整 MAC 不进入任何 SolveRecord 字段。

### 12.3 App 与 Replay 生命周期

至少覆盖：

1. 历史侧边栏在四个会话状态下都存在。
2. 点击历史“回放”打开对应记录。
3. 新纪录保存成功后自动打开该记录。
4. 打开 Replay 不卸载 SolvePage。
5. 打开 Replay 不销毁输入 adapter 或蓝牙连接。
6. Replay 打开时 `ready` 仍能接收打乱动作。
7. 进入 `inspection` 自动关闭 Replay。
8. `inspection/solving` 中 Replay 按钮禁用。
9. 切换历史记录会销毁旧 ReplayController。
10. Replay 手动关闭不 Reset 当前会话。

### 12.4 UI 与可访问性

至少覆盖：

1. 页面不存在 Logo/brand mark。
2. 顶部栏包含模式、输入、蓝牙、manual 和禁用的 AI 按钮。
3. manual 使用可键盘操作的 modal。
4. 目标打乱区域只有算法字符串。
5. Solve 魔方最大 152.5px 左右，Replay 最大 160px。
6. Replay 顺序为魔方、进度条、七阶段 table、文本窗口。
7. 七阶段使用 table 语义且阶段按钮可键盘触发。
8. skipped 阶段不可点击并显示文字状态。
9. 所有交互有可见 focus。
10. 200% 缩放时主要控件和历史表仍可操作。
11. `prefers-reduced-motion` 下没有非必要动画。

### 12.5 回归

必须继续通过 Phase 2 的：

- CFOP 白底/黄底检测；
- 七阶段 milestone 与 skipped；
- Inspect/Execute 与 pause 分配；
- 键盘输入；
- Moyu WeiLong V10 AI 解码、时间、断线和 MAC 安全；
- 外层双转、中层动作与坐标映射；
- 真实时间回放、动作跳转、阶段跳转和时间轴拖动；
- 无限相机旋转。

---

## 13. 实现顺序

### 13.1 数据契约与持久化

- 将 `createdAt` 改为 `completedAt`。
- 实现 `LocalSolveRepository`、迁移边界和 repository 测试。
- 正式入口使用同一个 repository 实例。
- 先验证刷新后历史恢复，再继续 UI 改造。

### 13.2 状态机

- 删除 `scrambling` 和 `finished`。
- 让 `ready` 接收打乱输入。
- 实现 random generation request id。
- 接入启动、Reset、完成后的自动 random。
- 接入 manual 覆盖和配置守卫。
- 修改 controller 测试，确认 solved 后同步回到 ready。

### 13.3 App Shell 与历史

- 删除 `AppView`。
- 固定挂载 SolvePage、历史侧边栏和顶部栏。
- 加载 IndexedDB 历史。
- 实现保存成功后的列表插入、失败重试和记录选择。

### 13.4 Replay 子窗口

- 将 ReplayPage 改为非模态 ReplayWindow。
- 保持 SolvePage 与输入 adapter 活动。
- 接入历史点击和新纪录自动打开。
- 接入 inspection 自动关闭。
- 保留现有 ReplayController 的真实时间行为。

### 13.5 UI 重构

- 写入已经锁定的 Absolutely 三项基础 token，并从它们派生其他中性色。
- 重写全局 CSS 结构，不追加第四层覆盖。
- 将蓝牙控件移入顶部栏。
- 增加 manual modal 和禁用 AI 按钮。
- 改造主区域、魔方尺寸和纯字符串打乱。
- 将七阶段列表改为 table。
- 增加空白文本输出区域。

### 13.6 验收

- 运行单元测试。
- 运行生产构建。
- 用键盘连续完成至少三局，刷新后检查三条历史。
- 用 Moyu WeiLong V10 AI 连续完成至少两局，确认连接未因 Replay 重建。
- 分别从历史打开旧记录和最新记录。
- 在 Replay 打开时完成下一条打乱，确认进入 inspection 自动关闭。
- 人工核对 Absolutely 色板、微软雅黑、25% 魔方尺寸和 Notion 风格。

---

## 14. 完成标准

第三阶段完成必须同时满足：

1. 运行时不再出现 `scrambling` 或 `finished`。
2. `ready` 直接承载目标打乱及打乱校验。
3. 启动、Reset、每局完成后都会自动生成 random。
4. manual 只能由玩家主动打开对话框并提交。
5. manual 不会成为下一局默认值。
6. solved 后同步回到 ready，不等待页面切换动画。
7. 完整记录写入 IndexedDB，刷新后仍存在。
8. 历史 table 显示复原时间和模式，并按完成时间倒序。
9. 每条记录保存明确的 `completedAt`。
10. Replay 显示本局完成日期与时间。
11. 历史侧边栏在任何会话状态下都保持可见。
12. 点击“回放”打开对应的 Replay 子窗口。
13. 新记录保存成功后自动打开对应 Replay。
14. Replay 打开时底层 ready 会话与输入 adapter 保持活动。
15. 进入 inspection 时 Replay 自动关闭并销毁其 controller。
16. inspection/solving 中不能打开 Replay 覆盖当前复原。
17. 打开/关闭 Replay 不断开已连接蓝牙。
18. 页面无 Logo、brand mark、Neo-Brutalism 粗框、硬阴影或网格背景。
19. UI 字体为微软雅黑。
20. UI 使用 Codex Absolutely 色板：强调色 `#CC7D5E`、背景 `#F9F9F7`、
    前景 `#2D2D2B`。
21. 顶部栏含模式、输入方式、蓝牙连接、manual 和禁用的 AI 按钮。
22. 目标打乱只以字符串显示在魔方上方。
23. Solve 魔方约为原 610px 上限的 25%，Replay 魔方约为原 640px 上限的 25%。
24. 魔方位于主区域中央。
25. Replay 进度条位于魔方下方。
26. 七阶段数据使用清晰、可访问、可点击跳转的 table。
27. 七阶段 table 位于进度条下方。
28. table 下方存在空白文本输出区域，但没有伪 AI 功能。
29. Phase 2 的蓝牙、CFOP、计时、回放和相机测试无回归。
30. `npm test` 全部通过。
31. `npm run build` 成功。
