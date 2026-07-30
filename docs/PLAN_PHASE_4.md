# 第四阶段：设置中心、CFOP 底色配置与 Cross/XCross 复盘分析计划

> 计划基线：`main` 分支，Phase 3 提交 `ef78039`，2026-07-29 当前工作区。
>
> Phase 4 必须建立在已提交的 Phase 3 上，
> 不得回退或覆盖历史记录、连续会话、蓝牙、CFOP、回放时间轴和相机控制逻辑。
>
> 本文只定义 Phase 4 的实现方案；本轮不修改业务代码、不安装依赖。

## 1. 阶段目标

Phase 4 在现有解题和复盘流程上增加可持久化设置与局后最佳解分析：

1. 顶部栏新增齿轮设置按钮，点击后打开应用内设置窗口。
2. 顶部栏原有“连接 AI”入口移入设置窗口；本阶段仍为禁用占位。
3. 设置窗口按复原模式组织参数；当前只有 CFOP 可用，Roux 和盲拧继续禁用。
4. CFOP 设置提供白底、黄底两个 checkbox，默认都选中，且任何时候至少保留一项。
5. CFOP 实时阶段检测只创建并跟踪用户选中的底色候选。
6. 明确 CFOP 阶段检测、七阶段记录和底色判定只属于 `method === "cfop"`。
7. 引入 [`torjusti/cube-solver`](https://github.com/torjusti/cube-solver)
   的 npm 包 `cube-solver`，在复盘页提供 Cross 和 XCross 最佳解分析。
8. Cross/XCross 分析覆盖设置中当前选择的全部底色。
9. Cross/XCross 的唯一局面输入是 `SolveRecord.scramble`；不得读取或评价玩家的
   `solutionAlg`、`moves`、CFOP steps 或用时。
10. 后续 AI 分析才同时读取打乱、玩家复原序列、阶段和时间数据。
11. 后续 AI 分析结果必须持久化到同一条 `SolveRecord`；刷新或再次点击回放时直接显示，
    不重复发起分析。
12. 分析有多组候选时，以“底色 + 步数”为核心信息显示候选按钮；点击候选后播放该解法。
13. 七阶段 table 下方依次显示分析按钮、候选解、独立 3D 演示器和 AI 总结文本框。
14. 复原阶段在计时器下方显示 DNF 按钮；点击后不确认，立即强制结束并保存历史记录。
15. DNF 记录和普通记录沿用同一存储、历史、复盘、阶段与分析流程；用户可见差异只有：
    总复原时间显示 `DNF`，以及玩家复原动画结束时魔方仍处于未复原状态。

本阶段不实现：

- AI 服务连接、鉴权、模型选择、提示词配置或总结生成；
- 使用 Cross/XCross 结果自动评价玩家复原序列；该工作属于后续 AI 分析；
- Roux、盲拧的阶段检测与局后分析；
- 红、橙、蓝、绿底；
- 云端设置同步、设置导入导出；
- 穷举并展示同一目标的全部等长最优公式；
- 修改现有真实时间回放算法；
- 持久化 Cross/XCross 候选；它们可由 scramble 确定性重算；
- 实际生成 AI 总结；本阶段只建立 AI 结果字段、保存路径和回显契约。

---

## 2. 当前实现基线

| 当前行为 | 现有位置 | Phase 4 目标 |
|---|---|---|
| 顶部栏直接显示禁用的“连接 AI” | [`SolvePage.tsx`](../src/solve/SolvePage.tsx) | 删除顶部栏入口，改为齿轮设置按钮；“连接 AI”移入设置窗口 |
| CFOP analyzer 固定创建白、黄两个 tracker | [`cfopAnalyzer.ts`](../src/cfop/cfopAnalyzer.ts) | 由设置传入非空底色集合，只创建被选择的 tracker |
| controller 无论方法都走 CFOP 初始化、更新和结束检查 | [`solveSessionController.ts`](../src/session/solveSessionController.ts) | 所有 CFOP 行为都受 `method === "cfop"` 守卫 |
| `SolveRecord` 固定含 CFOP 检测结果 | [`records.ts`](../src/types/records.ts) | Phase 4 仍只生成 CFOP 记录，但代码路径明确为 CFOP 专属 |
| 复原阶段没有主动放弃入口，记录只在逻辑 solved 后生成 | [`solveSessionController.ts`](../src/session/solveSessionController.ts) | 计时器下增加 DNF；点击后保存玩家已执行的动作并立即进入现有下一局流程 |
| 复盘 table 下方只有空白文本区域 | [`ReplayPage.tsx`](../src/replay/ReplayPage.tsx) | 替换为分析控制、候选解、独立演示器和 textarea |
| 记录没有 AI 分析字段，空白文本区域不会回显历史结果 | [`records.ts`](../src/types/records.ts)、[`ReplayPage.tsx`](../src/replay/ReplayPage.tsx) | 增加可选版本化 AI 结果，并从 IndexedDB 记录直接回显 |
| 复盘只有一套用于真实时间回放的 player/controller | [`replayController.ts`](../src/replay/replayController.ts) | 保持原回放不变，另建局后分析 player，不共享 controller |
| 小型身份信息使用浏览器本地存储，历史记录使用 IndexedDB | `src/input/`、`src/records/` | 设置使用带 schema 版本的 `localStorage` JSON |

Phase 4 不把局后最佳解分析塞进 `ReplayController`。`ReplayController` 继续只负责
“玩家真实复原过程”的时间映射；新的 analysis controller 负责“外部求解器生成的公式”。

---

## 3. 设置窗口

### 3.1 顶部栏入口

顶部栏删除原“连接 AI”按钮，在 Reset 左侧增加齿轮图标按钮：

```text
[模式] [输入] [蓝牙连接] [Manual 打乱]                    [设置 ⚙] [Reset]
```

约束：

- 使用内联 SVG 绘制齿轮，不新增图标依赖；
- 按钮有可见 tooltip 和 `aria-label="打开设置"`；
- 设置按钮在所有会话状态下均可打开；
- Replay 子窗口打开时，设置按钮仍属于底层 App Shell；
- 设置窗口打开后焦点进入窗口，关闭后焦点返回齿轮按钮。

### 3.2 窗口结构

使用原生 `<dialog>`，视觉继续沿用当前 Notion/Absolutely 风格：

```text
设置

复原模式
  CFOP
    底色
      [x] 白色
      [x] 黄色

  Roux（暂未支持）
  盲拧（暂未支持）

AI
  [连接 AI]（暂未支持）

                         [取消] [保存]
```

具体规则：

- CFOP section 可编辑；
- Roux、盲拧 section 显示但整体 disabled；
- “连接 AI”位于独立 AI section，保持 disabled 和
  `aria-disabled="true"`，不注册空 click handler；
- “取消”、Esc 和点击关闭按钮都放弃本次未保存草稿；
- “保存”仅在草稿通过校验时提交；
- 保存成功后立即关闭窗口，不显示多余 toast；
- 设置窗口不承载蓝牙 MAC，Moyu 身份输入继续由既有专用窗口负责。

### 3.3 至少选择一个底色

白底和黄底都使用 checkbox，不改成 radio：

- 默认两项都选中，以保持 Phase 2/3 的现有检测行为；
- 当只剩一项选中时，阻止取消最后一项；
- 最后一项 checkbox 可以保持 enabled，但取消操作必须被回滚并显示
  `role="status"` 提示“CFOP 至少选择一种底色”；
- 保存层再次执行同样的非空校验，不能只依赖 UI；
- 从本地存储读到空数组或非法值时恢复默认值。

---

## 4. 设置数据与浏览器本地持久化

### 4.1 数据契约

新增：

```ts
export const APP_SETTINGS_STORAGE_KEY = "cube-pulse.settings.v1";

export interface AppSettingsV1 {
  version: 1;
  methods: {
    cfop: {
      crossColors: CfopCrossColor[];
    };
  };
}

export const DEFAULT_APP_SETTINGS: AppSettingsV1 = {
  version: 1,
  methods: {
    cfop: {
      crossColors: ["white", "yellow"],
    },
  },
};
```

`crossColors` 在内存中保持数组，顺序固定为 `white`、`yellow`，便于稳定显示和测试。
读取时必须去重，不接受任意 string 强制转换成 `CfopCrossColor`。

### 4.2 存储选择

这里的“保存在浏览器本地文件中”实现为浏览器 profile 内的 `localStorage` JSON：

- 设置体积很小，且需要在 React 首次渲染前同步读取；
- 不使用 IndexedDB，避免为一个小型版本化对象引入异步启动状态；
- 不调用 File System Access API，不要求玩家选择磁盘文件；
- 若以后需要用户可见的本地文件，再单独增加导入/导出功能。

新增 `AppSettingsRepository` 或等价的小型模块，统一提供：

```ts
load(): AppSettingsV1;
save(settings: AppSettingsV1): void;
```

读取策略：

1. key 不存在：返回默认设置；
2. JSON 解析失败：返回默认设置；
3. `version !== 1`：交给显式 migration；没有 migration 时返回默认设置；
4. CFOP 底色含未知值：过滤未知值；
5. 过滤后为空：返回默认设置；
6. 返回深拷贝，调用者不能修改全局默认对象。

写入策略：

- 先运行纯函数 `normalizeSettings()`；
- 写入完整对象，不做分字段 merge；
- 捕获浏览器禁用存储、quota 或 security error；
- 保存失败时设置窗口保持打开并显示错误，不能假装保存成功。

### 4.3 所有权

`App` 是设置的唯一 React 所有者：

```text
localStorage
    ↓ load once
App.settings
    ├─→ SettingsDialog
    ├─→ SolveSessionController 的“下一局配置”
    └─→ ReplayPage 的局后分析配置
```

- `useState(() => settingsRepository.load())` 同步完成初始读取；
- 设置保存成功后先持久化，再更新 `App.settings`；
- `SolvePage` 只负责打开窗口和提交草稿，不自行读写 `localStorage`；
- `ReplayPage` 接收当前 settings，不自行读写 `localStorage`；
- controller 不直接依赖浏览器 storage，保持可测试。

---

## 5. CFOP 检测只属于 CFOP 模式

### 5.1 analyzer 接口

把：

```ts
createCfopAnalyzer()
```

改为：

```ts
createCfopAnalyzer(crossColors: readonly CfopCrossColor[])
```

约束：

- 输入必须非空；
- 只为指定底色创建 `CfopProgressTracker`；
- `initialize()`、`update()` 和 `finish()` 只遍历这些 tracker；
- `detectCfopFrame()` 只比较被选择的候选；
- 只选一个底色时直接返回该候选，不把未选择底色作为隐式 fallback。

### 5.2 controller 作用域

controller 对 CFOP 的所有调用都放进同一个模式分支：

```ts
if (state.method === "cfop") {
  // snapshot settings
  // create / initialize / update / finish CFOP analyzer
}
```

不得继续出现以下全局假设：

- 每种 `SolveMethod` 都必须创建 `CfopAnalyzer`；
- 每次动作都必须更新 CFOP tracker；
- 完成任何模式都必须通过“CFOP 分析器已初始化”检查；
- Roux/盲拧将来启用时也必须生成七个 CFOP step。

本阶段 UI 仍禁止选择 Roux 和盲拧，因此持久化的 `SolveRecord` 仍全部为 CFOP。
`createSolveRecord()` 可以继续接收必需的 CFOP analysis，但调用点必须位于
`method === "cfop"` 分支内。启用下一种复原法之前，再把 `SolveRecord` 重构为
按 `method` 区分的联合类型；Phase 4 不提前制造没有实际消费者的空 Roux 数据。

### 5.3 每局配置快照

玩家可以在任意会话状态打开设置，因此区分：

- `pendingCfopCrossColors`：最新保存的应用设置，供下一局使用；
- `activeCfopCrossColors`：当前局进入 inspection 时复制出的不可变快照。

规则：

1. 设置在 `ready` 且本局尚未开始时保存：下一次 inspection 使用新值；
2. 设置在 inspection/solving 中保存：当前 analyzer 不重建，新值从下一局生效；
3. 本局结束时的 rebuild analyzer 必须继续使用
   `activeCfopCrossColors`，不能读取最新设置；
4. Reset 清除 active 快照；
5. 建议把本局候选底色写入记录的可选审计字段，例如
   `cfopCandidateCrossColors?: CfopCrossColor[]`；
6. 旧记录缺少该字段时按 Phase 2/3 行为解释为白、黄都参与，不做 IndexedDB 迁移。

这样可以保证实时里程碑和结束时重放分析使用完全相同的底色集合。

---

## 6. DNF 强制结束

### 6.1 入口与可用状态

在 [`TimerDisplay.tsx`](../src/solve/TimerDisplay.tsx) 下方新增独立
`DnfButton`：

```text
复原时间
  12.34
  [DNF]
```

规则：

- 只在 `session.status === "solving"` 时显示；
- inspection、ready、correcting 状态不显示；
- 点击后不弹确认窗口，直接强制结束；
- 第一次点击后立即 disabled，防止重复提交；
- controller 已离开 solving 时再次调用为 no-op；
- 不提供键盘全局快捷键，避免玩家正常转动时误触；
- 按钮位于计时器下方、状态文案上方，不移动 3D 魔方和打乱区域。

controller 接口新增：

```ts
markDnf(): void;
```

`SolvePage` 只调用 controller，不自行构造或保存记录。

### 6.2 结束时序

DNF 点击按以下顺序处理：

1. 立刻把本次结束意图锁定为 `"dnf"`，拒绝重复结束；
2. 取消等待双转合并后自动判 solved 的 `pendingSolvedTimer`；
3. 把点击前已经收到、仍等待宽转合并窗口的蓝牙动作同步 flush；
4. flush 期间禁止普通 solved 路径抢先生成 `"completed"` 记录；
5. 使用点击时的单调时钟计算总复原耗时；
6. `durationMs` 取点击耗时与最后动作 `tMs` 的较大值，保持时间单调；
7. 从当前 tracker、当前 CFOP analyzer 和已记录动作生成 DNF 记录；
8. 调用与正常完成相同的 `repository.save()`、历史更新、自动打开复盘、
   reset runtime 和生成下一条 random 流程；
9. 不等待最后一个动画播放完毕，不向记录补任何虚假的复原动作。

正常 solved 和 DNF 必须汇入同一个内部结束函数：

```ts
finishSolve({
  outcome: "completed" | "dnf",
  solveMoves,
  durationMs,
});
```

禁止复制两套 repository 保存和下一局生命周期代码。

### 6.3 记录契约与兼容

新增：

```ts
export type SolveOutcome = "completed" | "dnf";

export interface SolveRecord {
  outcome?: SolveOutcome;
  durationMs: number;
  // 其他现有字段保持不变
}
```

兼容规则：

- 新记录总是显式写入 `outcome`；
- 旧 IndexedDB 记录缺少 `outcome` 时解释为 `"completed"`；
- `durationMs` 对 DNF 仍保存点击时的数值耗时，用于回放时间轴、pause 和阶段统计；
- 不把 `durationMs` 改成 `number | "DNF"`，避免破坏计算与排序；
- 不建立单独的 DNF object store，不改变历史排序规则；
- `solutionAlg` 和 `moves` 只包含玩家点击 DNF 前实际执行的复原动作。

统一新增显示 helper：

```ts
formatSolveResult(record): string
// DNF -> "DNF"
// completed -> "12.34s"
```

仅以下“总复原时间”位置使用该 helper：

- 左侧历史记录的“复原时间”列；
- Replay header 的“复原时间”；
- CFOP table 的“总计”时间；
- 其他表示整局结果的总时间位置。

观察时间、各 CFOP 阶段时间、Inspect、Execute、步数、TPS 等仍按已有数字规则显示。
不增加 DNF badge、特殊颜色、单独分组或额外说明，从而保持用户要求的其他呈现不变。

### 6.4 DNF 下的 CFOP 七阶段

当前 `createCfopSteps()` 要求七个 milestone 全部存在，不能直接接受中途结束记录。
Phase 4 必须让它显式接收 `outcome`，但仍返回相同的七行 table：

- DNF 前已经完成的阶段保持原 milestone、时间、动作和 pause 统计；
- 当前未完成阶段覆盖“上一个 milestone 结束后至 DNF 点击”的动作与时间；
- 当前阶段内部标记为 `"incomplete"`，但 table 不额外显示 DNF 文案；
- 之后尚未到达的阶段标记为 `"not-reached"`，沿用现有跳过行的破折号呈现；
- 七阶段顺序、列结构和可跳转行为保持不变；
- 不能伪造 Cross/F2L/OLL/PLL 已完成 milestone。

建议把 step 状态从仅靠 `skipped` 扩展为兼容字段：

```ts
completion?: "completed" | "incomplete" | "not-reached";
```

旧记录缺少 `completion` 时根据现有 `skipped` 规则解释，不做批量迁移。

若白、黄都参与检测，DNF 时仍用当前已有 milestone 进度选择更可信的 CFOP frame；
只选一个底色时直接使用该底色。frame 的选择不会改变 DNF 结果。

### 6.5 DNF 复盘

复盘继续使用：

```ts
adapter.setSetupAlg(record.scramble);
adapter.setAlg(record.solutionAlg);
```

因此 DNF 动画应自然表现为：

```text
完成打乱
  -> 播放玩家点击 DNF 前的真实动作
  -> 时间轴走到 durationMs
  -> 魔方停留在未复原状态
```

约束：

- 不追加求解器公式使魔方复原；
- 不在动画末尾调用 `resetToSolved()`；
- 最后动作早于 DNF 点击时，时间轴保留这段无动作尾部时间；
- 播放、暂停、速度、进度条、动作跳转仍与普通记录一致；
- Cross/XCross 分析仍只使用原始 scramble，因此同一 scramble 和同一底色设置下，
  completed 与 DNF 记录得到相同的局后最佳解候选。

---

## 7. `cube-solver` 外部依赖

### 7.1 版本与已知特性

计划安装 npm 包：

```json
"cube-solver": "2.4.1"
```

固定精确版本，不使用 `^`。上游当前公开 API 为：

```ts
solve(scramble: string, solver?: string): string;
initialize(solver: string): void;
```

本阶段使用：

- `solve(scramble, "cross")`；
- `solve(scramble, "xcross")`；
- `initialize("cross")`；
- `initialize("xcross")`。

上游说明 Cross 初始化较快，XCross 初始化约需 2 秒，并建议在 Web Worker 中使用。
因此不得在 React click handler 或主线程 render/effect 中直接同步调用 XCross。

### 7.2 兼容性验证门

该包发布时间较早，发布物是 bundle/UMD 风格。正式实现前先做一个最小兼容性验证：

1. Vite production build 可以解析包入口；
2. TypeScript 可以解析上游 `index.d.ts`；
3. Vite worker 能加载该包；
4. `solve("R U ...", "cross")` 返回字符串；
5. `solve(..., "xcross")` 不阻塞主线程；
6. production build 中没有依赖 Node-only global；
7. bundle 增量可记录，但不为本阶段设硬编码体积上限。

若默认 import 形式和发布物不兼容，只允许在自有 adapter 中增加窄兼容层，
不允许让 React 组件直接判断 `default`/namespace/global 三种导出形式。

### 7.3 Worker 边界

新增专用 Worker：

```text
ReplayAnalysisPanel
      ↓ request(jobId, scramble, kind, colors)
CubeSolverClient
      ↓ postMessage
cubeSolver.worker
      ↓ initialize + solve
cube-solver
```

建议消息契约：

```ts
type AnalysisKind = "cross" | "xcross";

interface SolverRequest {
  jobId: number;
  scramble: string;
  kind: AnalysisKind;
  colors: CfopCrossColor[];
}

interface SolverSuccess {
  jobId: number;
  ok: true;
  candidates: AnalysisCandidate[];
}

interface SolverFailure {
  jobId: number;
  ok: false;
  message: string;
}
```

生命周期：

- 第一次点击对应分析按钮时 lazy-create worker；
- Cross 和 XCross 各自只初始化一次；
- 同一个 scramble、kind、底色 key 的成功结果在页面存活期间缓存；
- record 切换、设置底色改变或组件卸载时递增 job id，忽略旧响应；
- 卸载 Replay 时 `worker.terminate()`；
- 一个 job 失败不能破坏真实时间回放 controller。

### 7.4 Cross/XCross 输入边界

Cross 和 XCross 是“打乱局面的最佳起步解”分析，不是玩家表现分析。每次请求只能由：

```text
record.scramble
+ 当前设置中选择的 cfop.crossColors
+ analysis kind（cross / xcross）
```

构造。以下字段严禁进入 `SolverRequest`、cache key 或方向 adapter：

```text
record.solutionAlg
record.moves
record.steps
record.durationMs
record.outcome
record.pauses
```

因此：

- 正常完成和 DNF 记录只要 scramble 与底色设置相同，Cross/XCross 候选必须相同；
- 玩家复原公式更快、更慢或中途结束，都不能改变求解器结果；
- `setupAlg` 从 scramble 和目标底色方向生成；
- `solutionAlg` 只来自 `cube-solver`，不能拼接玩家复原动作；
- cache key 使用 `scramble + kind + normalized colors + solver version`，不使用 record id；
- 单测要传入相同 scramble、不同玩家 moves/outcome，断言候选完全一致。

后续 AI 分析与此相反：它需要组合 scramble、玩家 `solutionAlg`/`moves`、CFOP
steps、pause、用时和 outcome，才能评价玩家的观察、选择和执行。两条分析管线不能
共用一个含糊的 `analyzeRecord()` 输入对象。

---

## 8. 底色方向与候选解生成

### 8.1 不直接把颜色字符串传给求解器

`cube-solver` 的 Cross/XCross 求解目标在求解器坐标系的底层。它没有
`solve(scramble, { crossColor: "white" })` 形式的颜色 API。

新增 `cubeSolverOrientationAdapter`，唯一负责：

1. 把记录中的原始打乱转换到“目标底色位于 D”的求解器坐标系；
2. 调用 `cube-solver`；
3. 把求解结果规范化成演示器和 UI 使用的公式；
4. 用项目自己的 cube state/CFOP inspector 验证目标确实完成；
5. 计算与当前记录一致的 HTM 步数，`R2` 算一步。

禁止在 React 组件中散落 `x`、`x2`、`y` 等方向 magic string。
白底和黄底的转换表必须集中定义，并由状态验证测试证明，而不是只凭目测。

### 8.2 Cross 候选

对设置中的每一种底色生成一个候选：

```ts
interface AnalysisCandidate {
  id: string;
  kind: "cross" | "xcross";
  crossColor: CfopCrossColor;
  slotId?: "front-left" | "front-right" | "back-left" | "back-right";
  setupAlg: string;
  solutionAlg: string;
  moveCount: number;
}
```

Cross 每个底色保留上游返回的最佳候选。若白、黄都选中，则至少得到两个颜色候选；
单个底色失败时仍可显示另一个底色的成功结果，同时给出局部错误说明。

### 8.3 XCross 候选

上游 XCross 求解器面向一个固定 F2L pair 位置。为了得到对玩家有用的最佳 XCross：

1. 对每个选中底色分别构造四个 F2L slot 方向；
2. 每个方向调用一次 XCross solver；
3. 把结果转换回统一的“该底色在底层”显示坐标；
4. 用 CFOP inspector 验证 Cross 完成且至少一个完整 F2L pair 完成；
5. 去除转换后公式相同的重复候选；
6. 按 `moveCount`、底色设置顺序、slot 固定顺序稳定排序；
7. 默认把最少步候选排在第一位，但不丢弃其他有效候选。

“最佳解”在 Phase 4 中定义为 `cube-solver` 对单个目标返回的解，并在所有目标
slot 候选中按 HTM 步数选最短者。由于上游 `solve()` 每次只返回一个字符串，
本阶段不宣称枚举了同一目标的全部等长最优公式。

### 8.4 失败与不可信结果

以下情况视为该候选失败：

- 返回空字符串但目标状态未完成；
- 返回无法由 cubing.js `Alg` 解析的公式；
- 应用 setup + solution 后没有完成指定颜色 Cross；
- XCross 没有同时完成 Cross 和至少一个 F2L pair；
- Worker 抛出异常。

验证失败的公式绝不能显示为“最佳解”，也不能送入 3D player。

---

## 9. 复盘页布局与交互

### 9.1 布局顺序

保持现有打乱、真实回放魔方、时间轴和七阶段 table 不变。table 下方改为：

```text
[Cross 分析] [XCross 分析]

分析状态 / 错误

[白底 · 7 步] [黄底 · 8 步]
或
[白底 · 前左 · 8 步] [白底 · 后右 · 9 步] ...

┌──────────────────┐
│  独立 3D 解法演示 │
└──────────────────┘

┌──────────────────┐
│    AI 总结文本框    │
└──────────────────┘
```

### 9.2 两个分析按钮

- 按钮文案固定为“Cross 分析”和“XCross 分析”；
- 当前正在执行的按钮显示“Cross 分析中…”或“XCross 分析中…”并 disabled；
- 两个 job 不并发执行；另一个按钮在当前 job 完成前 disabled；
- 分析不自动修改真实回放的时间、播放状态或速度；
- 相同 cache key 再次点击直接显示缓存结果；
- 设置底色变化后 cache key 变化，下一次分析覆盖全部新选择的底色。

### 9.3 候选按钮

Cross 标签：

```text
白底 · 7 步
黄底 · 8 步
```

XCross 同一底色有多组时增加 slot：

```text
白底 · 前左 · 8 步
白底 · 后右 · 9 步
```

交互：

- 分析完成后显示全部有效候选；
- 默认高亮第一项，但不自动播放，避免突然动画；
- 点击候选按钮后从头加载并播放该公式；
- 再次点击当前候选时从头重播；
- active button 使用 `aria-pressed="true"`；
- 候选区域用 `aria-live="polite"` 报告分析完成和数量。

### 9.4 独立 3D 演示器

新增 `AnalysisCubeViewer`，不能复用屏幕上方真实回放的 adapter 实例：

- setup 使用该候选的 `setupAlg`；
- alg 使用该候选的 `solutionAlg`；
- 每次候选点击都 jump to start 后播放；
- 播放器提供最小的播放/暂停/重播控制，或启用 cubing.js 原生简洁控制条；
- 初始方向使用候选的已转换坐标系，保证所选白底或黄底真实位于 D；
- 用户仍可拖动相机；
- 切换候选、record 或关闭 Replay 时销毁旧 player；
- 尊重 `prefers-reduced-motion`：不自动播放，只加载起始状态并等待用户按播放。

现有 `CubingPlayerAdapter` 缺少 `play()` 和面向分析的初始方向 API。
实现时优先新增独立的窄 `AnalysisPlayerAdapter`，避免把真实输入的 live timeline
职责继续塞进通用 adapter。

### 9.5 AI 总结文本框与持久化回显

3D 演示器下方保留：

```tsx
<textarea
  readOnly
  aria-label="AI 复盘总结"
  value={record.aiAnalysis?.summary ?? ""}
  placeholder="连接 AI 后，这里将显示复盘总结"
/>
```

- 不允许玩家误以为可输入；
- 高度沿用当前 `replay-text-output` 的最小高度；
- 当前 Phase 4 的“连接 AI”仍禁用，因此本阶段不主动触发 AI 请求；
- 旧记录或尚未分析的记录显示 placeholder；
- 记录已有 AI 结果时，首次打开 Replay 就直接显示内容；
- 关闭后再次点击“回放”不得重新请求 AI；
- 刷新浏览器后再次回放仍从 IndexedDB 读取并显示；
- Cross/XCross 候选不写入 `aiAnalysis`，二者是独立数据。

记录新增可选字段：

```ts
export interface AiReplayAnalysis {
  version: 1;
  summary: string;
  generatedAt: string;
}

export interface SolveRecord {
  aiAnalysis?: AiReplayAnalysis;
}
```

未来 AI 管线生成结果后必须先持久化到原记录，再报告成功：

```text
AI 生成结果
  -> repository.saveAiAnalysis(record.id, result)
  -> IndexedDB 用相同 record id 原子更新
  -> App.mergeRecords(updatedRecord)
  -> 当前 Replay 立即回显
  -> 下次回放直接读取，不重复分析
```

Repository 更新必须：

- 在同一个 readwrite transaction 内读取原记录、只替换 `aiAnalysis`、再 `put`；
- 保留 scramble、玩家 moves、CFOP steps、DNF outcome 和全部时间数据；
- record 不存在时失败，不允许凭 AI 结果创建残缺记录；
- 保存失败时显示“AI 分析结果保存失败 / 重试”，不能提示分析已永久保存；
- 同一记录重新分析时由用户显式触发，并用新结果覆盖旧 `aiAnalysis`；
- 旧记录没有该字段时无需 migration。

所有权继续遵守 Phase 3 的 App/Repository 边界：

```text
未来 AI 组件返回 AiReplayAnalysis
  -> ReplayPage.onSaveAiAnalysis(record.id, result)
  -> App 调用 repository.saveAiAnalysis(...)
  -> App 用返回的 updatedRecord 同时更新 records 和 selectedRecord
```

`ReplayPage` 不直接创建或持有 `LocalSolveRepository`。这样当前打开的 textarea
在保存成功后立即更新，同时历史侧栏与 IndexedDB 保持同一个 record 版本。

---

## 10. Cross/XCross 分析状态模型

不要用多个松散 boolean 表示异步状态：

```ts
type ReplayAnalysisState =
  | { status: "idle" }
  | { status: "loading"; kind: AnalysisKind; jobId: number }
  | {
      status: "success";
      kind: AnalysisKind;
      candidates: AnalysisCandidate[];
      selectedCandidateId: string | null;
      warnings: string[];
    }
  | { status: "error"; kind: AnalysisKind; message: string };
```

规则：

- record id 改变时回到 `idle`；
- CFOP 底色设置改变时保留当前画面到玩家再次分析，随后使用新 cache key；
- 新 job 开始时停止 analysis player，但不停止真实回放 player；
- success 但 candidates 为空应转换为 error；
- 用户可在失败后点击同一分析按钮重试；
- error 只显示在分析面板内，不写入全局 session error。

---

## 11. 文件改动范围

建议新增：

```text
src/settings/
  appSettings.ts
  appSettingsRepository.ts
  appSettings.test.ts
  SettingsDialog.tsx

src/analysis/
  analysisTypes.ts
  cubeSolverClient.ts
  cubeSolverWorker.ts
  cubeSolverOrientationAdapter.ts
  cubeSolverOrientationAdapter.test.ts

src/replay/
  ReplayAnalysisPanel.tsx
  AnalysisCubeViewer.tsx
  analysisPlayerAdapter.ts

src/solve/
  DnfButton.tsx

src/records/
  solveResult.ts
```

建议修改：

```text
package.json
package-lock.json
src/app/App.tsx
src/solve/SolvePage.tsx
src/session/solveSessionController.ts
src/session/solveSessionController.test.ts
src/cfop/cfopAnalyzer.ts
src/cfop/createCfopSteps.ts
src/cfop/detectCfopFrame.ts（仅在单候选需要显式处理时）
src/cfop/*.test.ts
src/types/records.ts
src/records/createSolveRecord.ts
src/records/LocalSolveRepository.ts
src/records/LocalSolveRepository.test.ts
src/history/HistorySidebar.tsx
src/replay/ReplayPage.tsx
src/replay/ReplayStepList.tsx
src/replay/replayUtils.ts
src/styles/global.css
```

不应修改：

```text
src/replay/replayController.ts 的真实时间映射
src/input/ 下的蓝牙协议与设备时钟
src/cube/liveMoveTimeline.ts
```

如果实现中发现必须改动“不应修改”列表，先记录原因并重新评估边界，不顺手重构。

---

## 12. 测试计划

### 12.1 设置

1. 首次读取返回白、黄都选中的默认值。
2. 正常保存和重新读取保持一致。
3. 缺失 key、非法 JSON、未知 version 都安全回退。
4. 未知底色被过滤。
5. 重复底色被去重并恢复稳定顺序。
6. 空底色数组不能被保存，读取到空数组恢复默认值。
7. repository 写入失败时不更新 App 中的已保存设置。
8. 设置窗口取消不提交草稿。
9. 最后一项 checkbox 不能被取消。
10. Roux、盲拧和“连接 AI”保持 disabled。

### 12.2 CFOP 模式边界

1. `createCfopAnalyzer(["white"])` 只创建并返回白底候选。
2. `createCfopAnalyzer(["yellow"])` 只创建并返回黄底候选。
3. 传入空数组抛出清晰错误。
4. 白、黄都选中时保持现有自动判定测试。
5. 中途保存新设置不改变当前 active analyzer。
6. finish rebuild 使用 active 快照，而不是最新 pending 设置。
7. 非 CFOP method 不创建、不更新、不 finish CFOP analyzer。
8. 现有 CFOP 记录仍固定生成七阶段，时间和 pause 统计无回归。

### 12.3 DNF 强制结束

1. inspection、ready、correcting 不显示 DNF 按钮，solving 显示。
2. 点击不要求确认，并且只生成一条记录。
3. controller 非 solving 状态调用 `markDnf()` 为 no-op。
4. DNF duration 使用点击时刻，不截断到最后动作时间。
5. 点击前已经收到的 pending 蓝牙动作被纳入记录。
6. pending solved timer 被取消，不会同时生成 completed 和 DNF 两条记录。
7. DNF 记录保存成功后进入与普通完成相同的下一局和自动复盘流程。
8. 记录显式写入 `outcome: "dnf"`；旧记录缺失 outcome 按 completed 读取。
9. 历史列表、Replay header 和阶段总计显示 `DNF`，不追加 `s`。
10. 观察时间、阶段时间、步数、TPS 和输入信息仍正常显示。
11. 已完成阶段保留，当前阶段为 incomplete，后续阶段为 not-reached。
12. DNF 仍固定生成七行 CFOP table，不伪造未完成 milestone。
13. 回放末尾魔方等于“scramble + 玩家实际 moves”的状态，并且不是 solved。
14. 最后动作到 DNF 点击之间的无动作尾部时间仍可在时间轴播放。
15. DNF 不追加 Cross/XCross 最佳解到玩家真实回放。
16. 键盘和蓝牙模式各覆盖一次 DNF。

### 12.4 求解方向、输入边界与公式验证

至少选择若干固定打乱作为 fixture：

1. 白底 Cross 返回结果应用后，白色 Cross 确实完成。
2. 黄底 Cross 返回结果应用后，黄色 Cross 确实完成。
3. 白、黄同时选择时两种颜色都产生候选。
4. 每个 Cross 候选的 `moveCount` 与公式 HTM 计数一致。
5. 白底 XCross 完成白 Cross 和至少一个 F2L pair。
6. 黄底 XCross 完成黄 Cross 和至少一个 F2L pair。
7. 四个 slot 转换后没有方向泄漏。
8. 重复公式被去重，排序稳定。
9. 非法或未完成目标的上游结果被拒绝。
10. 同一 fixture 在 Worker 和直接 adapter 测试中结果契约一致。
11. 相同 scramble、不同玩家 solution/moves/steps/outcome 得到完全相同的候选。
12. SolverRequest 和 cache key 不包含玩家复原序列、用时或 DNF outcome。

### 12.5 Worker 与异步生命周期

1. 第一次 Cross/XCross 请求各只初始化一次 solver。
2. job id 不匹配的旧响应被忽略。
3. 切换 record 后旧结果不显示。
4. 组件卸载会 terminate worker。
5. worker error 转换为可重试的面板错误。
6. XCross 运行时真实回放 controls 仍可操作，证明主线程未被阻塞。

### 12.6 3D 演示

1. 点击候选调用正确的 setup 和 solution。
2. 再次点击相同候选从头播放。
3. 白底候选以白色位于 D 的坐标显示。
4. 黄底候选以黄色位于 D 的坐标显示。
5. 切换候选销毁或重置旧动画。
6. analysis player 不修改 ReplayController state。
7. reduced motion 下不自动播放。

### 12.7 AI 结果持久化与回显

1. `saveAiAnalysis()` 只修改目标记录的 `aiAnalysis`。
2. 更新后 scramble、moves、steps、outcome 和所有时间字段保持逐字段相同。
3. record id 不存在时失败，不创建残缺记录。
4. 正常记录和 DNF 记录都能保存 AI 结果。
5. LocalSolveRepository 重新 `list()` 后仍能读到 AI summary。
6. Replay 初次打开已有结果的记录时直接显示 summary。
7. 关闭并再次点击回放不会触发新的 AI 请求。
8. 旧记录没有 `aiAnalysis` 时显示 placeholder。
9. 保存失败显示可重试错误，不宣称结果已永久保存。
10. 显式重新分析可覆盖旧结果，`generatedAt` 同步更新。

### 12.8 回归与静态验证

实现完成后运行：

```powershell
npm.cmd test
npm.cmd run build
git diff --check
```

并人工覆盖：

- 键盘与蓝牙各完成一局 CFOP；
- 键盘与蓝牙各执行一次 DNF，并确认回放末尾未复原；
- 白底 only、黄底 only、白黄同时选择；
- 刷新浏览器后设置仍在；
- 打开旧历史记录执行 Cross/XCross 分析；
- 对相同 scramble 的 completed/DNF fixture 确认 Cross/XCross 结果一致；
- 注入一条含 AI summary 的记录，刷新并重新回放后直接显示；
- 分析时操作上方真实回放；
- 快速切换历史记录后没有旧结果串入；
- XCross 首次初始化期间页面保持响应；
- 设置窗口的 Tab、Shift+Tab、Esc 和焦点返回。

---

## 13. 实现顺序

### 13.1 设置契约

1. 新增 settings 类型、默认值、normalize 和 repository。
2. 完成持久化与非法数据测试。
3. 让 `App` 成为 settings owner。

### 13.2 设置 UI

1. 增加齿轮按钮与 `SettingsDialog`。
2. 移动“连接 AI”占位入口。
3. 完成非空 checkbox 校验和可访问性。
4. 补齐 dialog 样式。

### 13.3 CFOP 检测接线

1. `createCfopAnalyzer()` 改为接受底色集合。
2. controller 增加 pending/active 配置快照。
3. 给所有 CFOP 生命周期调用增加 method 守卫。
4. 添加可选记录审计字段和旧记录 fallback。
5. 跑完整现有 CFOP/controller 测试。

### 13.4 DNF 记录与结束路径

1. 增加 `SolveOutcome`、旧记录 fallback 和 `formatSolveResult()`。
2. 把正常 solved 路径收敛到带 outcome 的共用 `finishSolve()`。
3. 实现 `markDnf()`、pending timer/input 处理和点击时 duration。
4. 让 `createCfopSteps()` 支持 incomplete/not-reached，同时固定返回七阶段。
5. 接入 `DnfButton`、历史与 Replay 总时间显示。
6. 验证 DNF 回放自然停在未复原状态。

### 13.5 外部依赖兼容性门

1. 安装并固定 `cube-solver@2.4.1`。
2. 验证 Vite、TypeScript、Worker 和 production build。
3. 先只完成一个黄底 Cross fixture。
4. 兼容性验证通过后再继续 UI，避免先写大量不可用组件。

### 13.6 方向 adapter 与 Worker

1. 建立颜色/slot 坐标转换。
2. 用项目 CFOP inspector 验证每个候选。
3. 实现 Worker 消息、初始化复用、job id 和错误转换。
4. 完成白/黄 Cross 与四 slot XCross fixture。

### 13.7 复盘分析 UI

1. table 下加入两个分析按钮。
2. 加入候选按钮和状态/错误区域。
3. 建立独立 `AnalysisCubeViewer`。
4. 加入从 `record.aiAnalysis` 读取内容的只读 AI textarea。
5. 接入缓存和 record/settings 失效规则。

### 13.8 AI 结果持久化契约

1. 给记录增加可选、版本化 `aiAnalysis`。
2. 给 LocalSolveRepository 增加原子 `saveAiAnalysis()`。
3. App 用更新后的同 id 记录替换内存版本。
4. Replay 对已有结果直接回显，对旧记录显示 placeholder。
5. 用注入结果的测试覆盖刷新和再次回放；本阶段不连接实际 AI 服务。

### 13.9 验收

1. 单测、build、`git diff --check`。
2. 在 production build 中验证 Worker 资源路径。
3. 人工执行完整设置、完成一局、自动打开复盘、分析、切换候选流程。
4. 核对改动未回退 Phase 3 提交 `ef78039`。

---

## 14. 完成标准

满足以下全部条件才算 Phase 4 完成：

1. 顶部栏有可访问的齿轮设置按钮。
2. 顶部栏不再直接显示“连接 AI”。
3. “连接 AI”在设置窗口中显示且仍为禁用占位。
4. 设置窗口显示 CFOP、Roux、盲拧，只有 CFOP 可配置。
5. CFOP 白底、黄底使用 checkbox，且至少选一项。
6. 默认设置为白、黄都选中。
7. 设置刷新后仍保存在浏览器本地。
8. 非法或空本地设置不会让应用无法启动。
9. CFOP analyzer 只检测设置中选择的底色。
10. 当前局使用进入 inspection 时的底色快照。
11. CFOP 检测代码明确受 `method === "cfop"` 守卫。
12. Roux/盲拧未来启用时不会被“CFOP analyzer 未初始化”阻塞。
13. solving 状态的计时器下方显示 DNF 按钮，其他状态不显示。
14. 点击 DNF 不弹确认并只生成一条历史记录。
15. DNF 与正常完成共用 repository 保存、下一局和自动打开复盘流程。
16. DNF 记录保留点击前所有实际动作，并用点击时刻计算 numeric `durationMs`。
17. 历史、Replay header 和 CFOP 总计的总复原时间显示三个字母 `DNF`。
18. DNF 的观察、阶段、Inspect、Execute、步数、TPS 和输入数据仍按普通记录呈现。
19. DNF 仍生成同结构的七阶段 table，不伪造未完成 milestone。
20. DNF 回放末尾停在玩家实际未复原状态，不追加求解公式或 solved reset。
21. 旧记录缺少 outcome 时仍按 completed 正常读取。
22. `cube-solver@2.4.1` 作为固定外部依赖进入 lockfile。
23. XCross 初始化和求解不阻塞 UI 主线程。
24. Cross/XCross 请求只由 scramble、当前底色和 analysis kind 构造。
25. Cross/XCross 不读取玩家 solution、moves、steps、用时、pause 或 outcome。
26. 相同 scramble/settings 的 completed 与 DNF 记录得到相同候选。
27. 复盘七阶段 table 下有 Cross、XCross 两个分析按钮。
28. 两类分析覆盖当前设置中选择的全部底色。
29. 每个显示的候选都经过项目 cube state 验证。
30. 候选按钮至少显示底色和 HTM 步数。
31. 多个 XCross 候选能区分 slot，并按步数稳定排序。
32. 点击候选会在独立 3D 演示器中从头播放。
33. 演示器默认把该候选底色置于底层。
34. 分析演示不改变上方真实回放的时间轴和播放状态。
35. 3D 演示器下方有只读的 AI 总结文本框。
36. AI 分析结果保存为同一条 SolveRecord 的版本化可选字段。
37. AI 结果更新不覆盖 scramble、玩家动作、CFOP、DNF 和时间数据。
38. 已有 AI 结果的记录再次回放或刷新后回放时直接显示，不重复请求。
39. Worker 失败可重试，旧异步响应不会串到新记录。
40. 现有历史、连续会话、蓝牙、CFOP 七阶段、pause 和真实回放测试无回归。
41. `npm.cmd test`、`npm.cmd run build` 和 `git diff --check` 全部通过。

---

## 15. 上游依据与实现时需再次确认的事项

- 上游 README 声明 `cross` 和 `xcross` 两种 solver，并说明求解目标默认位于底层：
  <https://github.com/torjusti/cube-solver#available-solver-types>
- 上游 README 说明 XCross 初始化约需 2 秒并建议使用 Web Worker：
  <https://github.com/torjusti/cube-solver#notes>
- 上游类型入口：
  <https://github.com/torjusti/cube-solver/blob/master/index.d.ts>

实施时必须以实际安装的 `2.4.1` 发布物为准再次验证 import 形态、Worker 打包和
方向转换。计划不把未经状态测试的旋转公式当成已确认事实。
