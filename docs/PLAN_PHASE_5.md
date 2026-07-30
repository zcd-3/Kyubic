# 第五阶段：盲拧模式、固定朝向、筛选打乱与彳亍编码计划

> 计划基线：`main` 分支，Phase 4 提交 `6eddb05`，2026-07-30 当前工作区。
>
> Phase 5 必须建立在已经完成的 Phase 4 上，不得回退或覆盖连续会话、
> IndexedDB 历史、蓝牙设备时钟、逻辑动作合并、CFOP 七阶段、DNF、
> Cross/XCross 分析、AI 结果持久化、真实时间回放和相机控制。
>
> 当前工作区已有与本计划无关的 `index.html` 未提交修改；实现 Phase 5 时必须保留。
>
> 本文只定义 Phase 5 的实现方案；本轮不修改业务代码、不安装依赖、不实现盲拧阶段分析。

## 1. 阶段目标

Phase 5 开放现有的盲拧入口，并建立一条与 CFOP 明确分开的盲拧流程：

1. `MethodSelect` 中的“盲拧”从禁用占位改为可选择的 `bld` 模式。
2. 设置窗口中的盲拧区域改为可配置表单，所有新字段暂时都使用原生
   `<select>`：
   - 编码方案：暂时只有“彳亍编码”；
   - 棱缓冲位；
   - 角缓冲位；
   - 固定朝向的朝上颜色；
   - 固定朝向的朝前颜色。
3. 盲拧打乱区提供筛选条件：
   - 不筛选；
   - 棱块全复原，即只练角块；
   - 角块全复原，即只练棱块。
4. 筛选打乱采用“生成候选、检查状态、不满足则继续生成”的流程。
5. 每一条盲拧打乱都显示与该打乱、编码方案、缓冲位和固定朝向对应的
   solving code。
6. 盲拧打乱区另设 `Next` 按钮；它与 Reset 共用“放弃当前局并生成下一条”
   的底层重启路径。
7. solving code 随 scramble 一起进入当前局快照并保存到 `SolveRecord`。
8. 盲拧记录同时保存本局使用的：
   - 编码方案；
   - 棱缓冲位；
   - 角缓冲位；
   - 固定朝向；
   - 打乱筛选条件。
9. 盲拧复盘显示 solving code；缓冲位和固定朝向只保存，不在 Phase 5
   复盘 UI 中显示。
10. 盲拧暂时不拆分阶段，但每条记录固定保存唯一一段 `id: "all"` 的 step，
    覆盖第一步 solving 动作到结束的完整动作时间轴。
11. 盲拧复盘继续使用与 CFOP 相同的进度条、动作列表、播放/暂停、逐步、
    倍速、拖动定位和真实时间动画。
12. 盲拧不做 CFOP 式阶段分析。盲拧复盘的成绩区域只显示一个“总时间”，
    不分别显示观察时间和复原时间。
13. 盲拧总时间从进入观察阶段开始连续计时，到复原完成或点击 DNF 为止，
    即：

```text
盲拧总时间 = solving 前观察时间 + solving 动作时间
```

14. 固定朝向是盲拧模式的坐标系，不只是 3D 相机偏好：
    - 所有生成、显示、匹配、保存、编码和回放序列最终都使用该坐标系；
    - 蓝牙设备动作必须先转换到该固定视角；
    - 页面显示的 scramble 被直接认定为固定朝向坐标下的序列；
    - 不再由盲拧逻辑独立写死“白上绿前”。

例如玩家选择“黄上蓝前”后：

```text
显示的 R
  = 黄上蓝前视角中的右层转动

蓝牙设备原始信号
  -> 设备面/颜色
  -> 黄上蓝前固定坐标
  -> scramble matcher / tracker / record / solving code
```

本阶段不实现：

- 盲拧分阶段识别、记忆/执行拆分、字母对耗时或循环耗时分析；
- Speffz、自定义编码表或自定义循环优先级；
- 奇偶筛选、编码长度筛选、翻色/翻棱数量筛选、小循环数量筛选；
- 任意指定块状态或缓冲块状态筛选；
- 多盲、四盲、五盲；
- 自动判断玩家实际使用了哪一种盲拧公式；
- 从蓝牙陀螺仪自动推断玩家拿法；
- 修改 CFOP 的计时定义、七阶段数据或当前白/黄底设置；

---

## 2. 当前实现基线与必须拆开的边界

| 当前行为 | 现有位置 | Phase 5 目标 |
|---|---|---|
| `SolveMethod` 已包含 `"bld"`，但下拉框禁用 | [`records.ts`](../src/types/records.ts)、[`MethodSelect.tsx`](../src/solve/MethodSelect.tsx) | 解禁 `bld`，方法切换时生成与方法匹配的打乱 |
| 设置只有 CFOP 底色和 AI | [`appSettings.ts`](../src/settings/appSettings.ts)、[`SettingsDialog.tsx`](../src/settings/SettingsDialog.tsx) | 升级设置 schema，加入盲拧编码、双缓冲位和固定朝向 |
| 随机打乱接口只返回 `Promise<string>` | [`ScrambleGenerator.ts`](../src/scramble/ScrambleGenerator.ts) | 保留普通打乱接口，新增可返回筛选元数据与 solving code 的盲拧服务 |
| 当前随机打乱固定调用 cubing.js `333` | [`cubingScrambleGenerator.ts`](../src/scramble/cubingScrambleGenerator.ts) | CFOP 继续使用；盲拧改走独立筛选生成器 |
| controller 完成时必须拿到 CFOP analysis | [`solveSessionController.ts`](../src/session/solveSessionController.ts) | 将完成流程拆成公共结束逻辑与 method-specific record builder |
| `SolveRecord` 强制包含 CFOP 七阶段字段 | [`records.ts`](../src/types/records.ts) | 改为可判别的 CFOP/BLD 记录；旧 CFOP 记录继续可读 |
| `durationMs` 从第一步 solving 动作开始 | [`solveSessionController.ts`](../src/session/solveSessionController.ts) | 保留动作时间轴语义，另加 method-aware `resultTimeMs` |
| Timer 在进入 solving 时从 0 重新显示 | [`TimerDisplay.tsx`](../src/solve/TimerDisplay.tsx) | CFOP 不变；BLD 从观察开始连续显示总时间 |
| 蓝牙 mapper 每局从 identity 开始 | [`bluetoothFaceMapper.ts`](../src/input/bluetoothFaceMapper.ts) | BLD 由固定朝向生成初始映射，随后继续跟踪 `M/S/E` 导致的中心变化 |
| 3D player 的 solved/reset 没有局级朝向 | [`cubingPlayerAdapter.ts`](../src/cube/cubingPlayerAdapter.ts) | 增加固定朝向基底，Reset 后仍显示本局选定朝向 |
| Replay 无条件创建真实回放并显示 CFOP table | [`ReplayPage.tsx`](../src/replay/ReplayPage.tsx) | 先按 `record.method` 分支；BLD 使用最小复盘视图 |
| 历史列表始终显示 `record.durationMs` | [`HistorySidebar.tsx`](../src/history/HistorySidebar.tsx) | 统一通过 method-aware 结果时间 helper 显示 |

Phase 5 的关键不是把一个 `<option>` 解禁，而是建立以下不变量：

```text
一条 BLD scramble
  + 生成时的筛选条件
  + 生成时的 BLD 设置快照
  + 由该快照计算的 solving code
  + 同一固定坐标下收到的玩家动作
  = 一条不可拆开的盲拧会话
```

设置按钮本身是会话终止边界：点击打开设置时就无确认放弃当前局。
保存后立即用新设置 Reset 并生成完整的新 scramble/code；旧局不得恢复，
也不得出现旧 scramble 配新 buffer 或旧 code 配新朝向。

---

## 3. 盲拧设置

### 3.1 设置契约升级

当前 `AppSettingsV1` 不能直接增加字段后仍声称是完整的 version 1。
Phase 5 新增 `AppSettingsV2`，并显式迁移 V1：

```ts
export type CubeColor =
  | "white"
  | "yellow"
  | "green"
  | "blue"
  | "red"
  | "orange";

export type BldCodeScheme = "chichu";

export interface FixedOrientation {
  up: CubeColor;
  front: CubeColor;
}

export interface BldSettingsV1 {
  version: 1;
  codeScheme: BldCodeScheme;
  edgeBuffer: EdgeBufferSticker;
  cornerBuffer: CornerBufferSticker;
  orientation: FixedOrientation;
}

export interface AppSettingsV2 {
  version: 2;
  ai: {
    enabled: boolean;
  };
  methods: {
    cfop: {
      crossColors: CfopCrossColor[];
    };
    bld: BldSettingsV1;
  };
}
```

约束：

- V1 中已有的 `ai.enabled` 和 CFOP `crossColors` 原样迁移；
- 新设置写入 V2 key；
- 首次读取时先读 V2，没有时再读旧 V1 key 并迁移；
- 不删除旧 key，避免升级失败时丢失旧设置；
- 非法颜色、非法 buffer、未知编码方案和无效朝向都回退到一组完整合法默认值；
- runtime 不得在 controller、mapper、encoder 或 player 中再次各自硬编码白上绿前；
- 即使迁移默认值恰好是白上绿前，BLD 每一局也必须从
  `settings.methods.bld.orientation` 读取并建立快照；
- 保存失败时 App 内存设置与 controller pending 设置都不得提前改变。

### 3.2 为什么 buffer 必须是“有方向的缓冲位”

solving code 需要知道缓冲贴纸，而不只是知道某一整块 cubie。
例如 `UF` 和 `FU` 属于同一棱块，但代表不同的缓冲贴纸方向。

因此两个 select 的值应定义为：

```ts
export type EdgeBufferSticker =
  | "UF" | "FU"
  | "UR" | "RU"
  | "UB" | "BU"
  | "UL" | "LU"
  | "DF" | "FD"
  | "DR" | "RD"
  | "DB" | "BD"
  | "DL" | "LD"
  | "FR" | "RF"
  | "FL" | "LF"
  | "BR" | "RB"
  | "BL" | "LB";

export type CornerBufferSticker =
  | "UFR" | "FRU" | "RUF"
  | "URB" | "RBU" | "BUR"
  | "UBL" | "BLU" | "LUB"
  | "ULF" | "LFU" | "FUL"
  | "DRF" | "RFD" | "FDR"
  | "DFL" | "FLD" | "LDF"
  | "DLB" | "LBD" | "BDL"
  | "DBR" | "BRD" | "RDB";
```

这些名称全部属于玩家选定的固定坐标，不属于设备原始坐标。
UI 可以显示：

```text
UF（黄-蓝）
UFR（黄-蓝-红）
```

括号中的颜色由当前 `up/front` 派生，不能再维护一套手写重复表。

### 3.3 固定朝向 select

设置窗口使用两个 select：

```text
朝上颜色  [黄色 ▼]
朝前颜色  [蓝色 ▼]
```

合法性规则：

1. 朝上与朝前不能是同一种颜色；
2. 朝前不能是朝上颜色的对面色；
3. 朝上确定后，朝前 select 只启用四个相邻颜色；
4. 如果用户先改朝上，导致当前朝前无效，自动切到稳定排序中的第一个合法相邻色；
5. 保存前再次在 domain normalizer 中验证，不能只相信 DOM disabled；
6. 六种朝上颜色乘四种朝前颜色，必须得到且只得到 24 个合法朝向。

颜色对面关系只在一个共享模块中定义：

```ts
white  <-> yellow
green  <-> blue
red    <-> orange
```

### 3.4 设置窗口布局

盲拧区域不再是 disabled row：

```text
复原模式

CFOP
  [现有白底/黄底设置]

Roux（暂未支持）

盲拧
  编码方案  [彳亍编码 ▼]
  棱缓冲位  [UF ▼]
  角缓冲位  [UFR ▼]
  朝上颜色  [黄色 ▼]
  朝前颜色  [蓝色 ▼]
```

所有 select 都必须有 `<label>` 或等价 `aria-label`。
“暂时只有一个选项”也仍使用 select，为以后增加方案保留稳定数据契约。

### 3.5 打开设置即放弃当前局

设置按钮对所有方法都使用相同的会话语义，不只针对 BLD：

```text
点击“设置”
  -> 立即取消当前局
  -> App 关闭当前 selectedRecord/replay window
  -> 使旧 scramble worker/job 失效
  -> 清理 inspection/solving/pending timers
  -> 重置 tracker、mapper 与 player
  -> 清空当前 scramble/code/moves
  -> 打开 SettingsDialog
```

不弹“是否放弃”确认框。SettingsDialog 打开后，原局已经不可恢复。
设置打开动作需要由 `App` 与 `SolvePage` 协作，不能只保留为
`SolvePage` 内部的 `setSettingsDialogOpen(true)`，因为只有 App 能清除
`selectedRecord`，保证保存后新打乱不会被旧 Replay 覆盖。

保存成功：

```text
repository.save(newSettings)
  -> App 接收已 normalize 的设置
  -> controller 接收新 method settings
  -> 关闭 dialog
  -> controller.reset()
  -> 立即按当前 method 和新设置生成新 scramble/code
  -> selectedRecord 保持 null，页面直接显示新打乱数据
```

保存失败：

- dialog 保持打开并显示错误；
- App 与 controller 继续持有旧设置；
- 已经放弃的原局仍不恢复；
- 用户可重试保存，或取消后按旧设置开始新局。

取消或按 Esc 关闭：

```text
关闭 dialog
  -> controller.reset()
  -> 使用未修改的旧设置生成新局
```

BLD 仍需要 `activeBldSettings`：

- 每次 Reset 开始生成时，从 App 已保存设置复制一份 active 快照；
- scramble、code、固定坐标 mapper 和最终 record 全部只读该快照；
- 因为打开设置已经先放弃当前局，不再存在“设置延迟到当前局结束后生效”的路径。

---

## 4. 固定朝向是 domain 坐标，不是相机偏好

### 4.1 单一朝向模型

新增一个纯 domain 模块，例如：

```text
src/orientation/fixedOrientation.ts
```

它从 `FixedOrientation` 派生：

```ts
export interface ResolvedFixedOrientation {
  up: CubeColor;
  front: CubeColor;
  rotationAlg: string;
  deviceFaceToLogicalFace: Readonly<Record<OuterFace, OuterFace>>;
  logicalFaceColors: Readonly<Record<OuterFace, CubeColor>>;
}
```

禁止在 Settings、Bluetooth、encoder 和 player 中分别写四套黄上蓝前判断。

### 4.2 通过 24 个中心朝向求映射

不要手写大量 `if (yellow && blue)` 分支。
使用 cubing.js 的 3x3 `CENTERS` orbit，从 solved pattern 出发用 `x/y/z`
枚举 24 个整体朝向：

1. 记录每个朝向的中心颜色位于哪个逻辑面；
2. 找到 `U` 中心等于 `up` 且 `F` 中心等于 `front` 的唯一状态；
3. 保存产生该状态的规范化 `rotationAlg`；
4. 由同一状态反推出 device/physical face 到 logical face 的映射；
5. 对 24 种合法朝向做唯一性测试。

这样“黄上蓝前”只是 24 个朝向之一，不需要特殊代码。

### 4.3 规范序列边界

Phase 5 以后，BLD session 的 canonical notation 定义为：

```text
玩家固定朝向下的 U D L R F B M S E
```

各输入边界如下：

| 来源 | 输入含义 | 是否转换 |
|---|---|---|
| BLD 筛选生成器 | 固定朝向下的打乱 | 已是 canonical，不再转换 |
| Manual 打乱 | 用户按固定朝向输入 | 直接认定 canonical，不再转换 |
| 键盘/调试按钮 | 当前固定视角中的面 | 直接认定 canonical |
| 蓝牙外层动作 | 设备传感器面 | 必须映射到 fixed orientation |
| 合成 `M/S/E` | 已映射的两次外层动作 | 在 fixed orientation 中合成 |
| SolveRecord | canonical | 原样保存 |
| solving code | canonical scramble 的局面 | 在同一固定坐标计算 |
| Replay | record 中的 canonical 序列 | 使用 record 朝向显示 |

不得把 `rotationAlg` 前缀写进 `scramble`、`solutionAlg` 或 `moves`。
整体旋转只用于建立坐标和 3D 显示基底。

### 4.4 蓝牙映射顺序

现有 `BluetoothFaceMapper` 已经解决了 `M/S/E` 之后中心位置变化的问题。
Phase 5 不删除该能力，而是把 identity 初始值改成可注入：

```ts
new BluetoothFaceMapper(
  activeOrientation.deviceFaceToLogicalFace,
);
```

数据流固定为：

```text
Moyu packet MOVE_TABLE 面名
  -> 固定朝向初始映射
  -> 当前动态中心映射
  -> logical outer move
  -> 同时动作合并（可能得到 M/S/E）
  -> tracker / matcher / timing / record
```

当合成出 `M/S/E` 时，继续调用 `applySliceMove()` 更新动态中心坐标。
`reset()` 不能再总是恢复 identity，而要恢复“本局固定朝向的初始映射”。

CFOP 保持当前 identity 行为，不因 BLD 的设置发生变化。

### 4.5 动画与逻辑动作仍然分开

现有蓝牙同时动作会：

- 用两个原始外层动作做 3D 动画；
- 用一个 canonical `M/S/E` 写 tracker、CFOP 和 record。

BLD 下仍保留双流，但动画外层动作也要先映射到 fixed orientation：

```text
设备 raw outer moves
  -> fixed orientation outer moves
  -> 3D animation

fixed orientation outer pair
  -> M/S/E canonical move
  -> tracker / BLD record
```

不能把设备 raw `D` 直接送进已经显示“黄上蓝前”的 player，否则画面和记录会转不同的面。

### 4.6 3D player 的朝向基底

给 `CubingPlayerAdapter` 增加独立于 scramble/alg 的朝向能力，例如：

```ts
setPuzzleOrientation(rotationAlg: string): void;
```

adapter 内部维护：

```text
orientation setup
scramble setup
live/replay alg
```

最终显示 setup 可以组合，但公开语义不能混在一个字符串里。

要求：

- BLD solved 状态直接显示玩家选择的朝上/朝前颜色；
- `resetToSolved()` 保留本局朝向，只清除 scramble 和 live moves；
- BLD scramble 完成后 3D 状态与 logical tracker 一致；
- Replay 使用记录里的朝向，而不是当前应用设置；
- 旧 CFOP 记录继续白上绿前；
- 相机拖动仍只改变观看角度，不改变 fixed orientation domain 坐标。

---

## 5. 盲拧筛选打乱生成器

### 5.1 筛选类型

筛选条件属于当前生成器会话，不属于全局 BLD 设置：

```ts
export type BldScrambleFilter =
  | "none"
  | "edges-solved"
  | "corners-solved";
```

UI 文案：

| 值 | 文案 | 实际训练内容 |
|---|---|---|
| `none` | 不筛选 | 完整盲拧 |
| `edges-solved` | 棱块全复原 | 只练角块 |
| `corners-solved` | 角块全复原 | 只练棱块 |

“棱块全复原”必须同时满足棱块位置正确和方向为 0；
“角块全复原”必须同时满足角块位置正确和方向为 0。

### 5.2 为什么不能从完整随机状态盲目碰撞

直接反复调用普通 3x3 完整随机状态生成器，直到 12 个棱块全部复原，
命中概率极低，产品上等同于永久 loading。

本项目已经安装并固定 `cube-solver@2.4.1`，其公开 scrambler 类型包含：

```text
corners  -> corners-only scramble
edges    -> edges-only scramble
```

因此使用“有方向的候选源 + 最终筛选器”：

| 目标筛选 | 候选源 | 项目最终验证 |
|---|---|---|
| 不筛选 | 现有 cubing.js `333` 或 `cube-solver` `3x3` | 非 solved，scramble 可解析 |
| 棱块全复原 | `cube-solver.scramble("corners")` | `areEdgesSolved(pattern)` |
| 角块全复原 | `cube-solver.scramble("edges")` | `areCornersSolved(pattern)` |

候选源提高命中率，最终 KPattern 检查才是项目的权威判断。
这仍然满足“不断生成直到满足筛选条件”的需求，同时不会依赖外部库名称就盲目信任结果。

### 5.3 筛选检查

新增纯函数：

```ts
export function areEdgesSolved(pattern: KPattern): boolean;
export function areCornersSolved(pattern: KPattern): boolean;
export function matchesBldFilter(
  pattern: KPattern,
  filter: BldScrambleFilter,
): boolean;
```

依据当前项目使用的 cubing.js Reid order：

```text
EDGES:
  pieces[i] === i
  orientation[i] === 0

CORNERS:
  pieces[i] === i
  orientation[i] === 0
```

额外统一拒绝：

- 空字符串；
- parser 无法解析的算法；
- 应用后仍为整 cube solved 的算法；
- 不满足所选 filter 的算法；
- 无法产生合法 solving code 的状态。

### 5.4 Worker 与有界重试

`cube-solver.scramble()` 是同步计算，不在 React 主线程执行筛选循环。
新增独立 worker：

```text
src/bld/bldScrambleWorker.ts
src/bld/bldScrambleClient.ts
```

建议请求/响应：

```ts
export interface BldScrambleRequest {
  jobId: number;
  filter: BldScrambleFilter;
  settings: BldSettingsV1;
}

export interface GeneratedBldScramble {
  scramble: string;
  filter: BldScrambleFilter;
  code: BldSolveCode;
  attemptCount: number;
}
```

worker 内执行：

```text
generate candidate
  -> parse/apply to KPattern
  -> reject solved
  -> test filter
  -> calculate code
  -> success

任何一步失败
  -> 下一次 candidate
```

安全约束：

- 禁止主线程 `while (true)`；
- worker 仍设最大尝试次数，例如 100 次；
- 达到上限后返回稳定错误并允许用户重试或 Next；
- client 使用递增 `jobId`，忽略旧响应；
- Next/Reset/method change/destroy 都使旧 job 失效；
- `attemptCount` 只用于诊断和测试，本阶段不要求显示给用户；
- BLD worker 与现有 Cross/XCross worker 使用不同消息类型或不同文件，
  不把打乱生成请求误路由到分析结果。

### 5.5 Generator 不只返回字符串

普通 `ScrambleGenerator.generate(): Promise<string>` 可以继续服务 CFOP。
BLD 不应把 code 塞进另一个无关联 state；它的成功结果必须原子返回：

```ts
interface GeneratedBldScramble {
  scramble: string;
  code: BldSolveCode;
  filter: BldScrambleFilter;
  settingsSnapshot: BldSettingsV1;
}
```

controller 只有拿到完整结果后，才能一次性把 `scrambleLoadState` 切到 ready。
不能先显示 scramble、稍后再悄悄补 code，因为用户可能已经开始打乱。

### 5.6 Manual 打乱

BLD 的 Manual 打乱也必须有 code：

1. 用户输入的序列直接按当前 fixed orientation 解析；
2. 使用 active BLD settings 计算局面和 code；
3. 成功后原子替换 scramble + code；
4. 失败则保留原打乱并显示错误；
5. Manual 打乱不套用随机 filter，但记录中写
   `scrambleFilter: "manual"`，避免伪称满足某一随机筛选。

相应记录类型可使用：

```ts
type BldRecordScrambleFilter =
  | BldScrambleFilter
  | "manual";
```

---

## 6. 彳亍编码与 solving code

### 6.1 独立 encoder

新增：

```text
src/bld/chichuScheme.ts
src/bld/bldEncoder.ts
src/bld/bldTypes.ts
```

接口：

```ts
export interface BldSolveCode {
  version: 1;
  scheme: "chichu";
  corners: string[];
  edges: string[];
  display: {
    corners: string;
    edges: string;
  };
}

export function encodeBldState(
  pattern: KPattern,
  settings: BldSettingsV1,
): BldSolveCode;
```

输出保留结构化字母数组，不只保存一个拼接字符串，原因是：

- 后续可以按字母对显示；
- 角、棱不会因空格格式变化而混淆；
- repository 可以验证；
- Phase 5 虽不做阶段分析，未来无需重新解析旧文本。

### 6.2 编码坐标

encoder 的 pattern 必须来自：

```text
solved logical KPattern
  + 当前显示 scramble（已认定为 fixed orientation）
```

不要再把 `rotationAlg` 应用到 encoder pattern。
固定朝向已经通过“所有面名均为 logical”进入系统；再旋转一次会双重转换。

### 6.3 彳亍表与顺序

Phase 5 只支持：

```ts
scheme: "chichu"
```

内部常量需要明确：

- cubing.js Reid order 到盲拧 piece order 的转换；
- 8 个 corner cubie 的三个有向 sticker；
- 12 个 edge cubie 的两个有向 sticker；
- 彳亍字母表；
- cycle break 的固定优先级；
- buffer sticker 自身不输出普通目标码；
- 原地翻棱、角扭和小循环的确定性处理。

参考 piece 顺序采用 csTimer BLD Helper 公布的顺序：

```text
corners: UFR UFL UBL UBR DFR DFL DBL DBR
edges:   UR UF UL UB DR DF DL DB FR FL BL BR
```

但不得直接复制 csTimer 的 GPL 源码实现。
应根据公开行为独立实现，并使用固定输入/输出 fixture 与参考工具交叉验证。

### 6.4 编码完整性

Phase 5 的 solving code 不是只处理普通大循环。
至少覆盖：

- buffer 在循环中；
- buffer 已归位但仍有未解决外部循环；
- 多个外部小循环；
- 棱块原地翻转；
- 角块原地扭转；
- 棱 parity 与角 parity 一致的合法状态；
- 所有棱已复原；
- 所有角已复原；
- 某一类完全没有编码目标时显示“已复原”，而不是空白错误。

输出配对显示可以是：

```text
角：AB CD E
棱：GH IJ KL
```

如果最后剩单字母，保留单字母，不伪造配对。

### 6.5 参考结果验证

至少准备以下 fixture：

1. solved 状态；
2. 一条普通完整 BLD scramble；
3. 棱块全复原、角块未复原；
4. 角块全复原、棱块未复原；
5. buffer 在原位但存在外部循环；
6. 单组原地翻棱；
7. 合法角扭组合；
8. parity case；
9. 同一状态使用两个不同 buffer；
10. 同一物理状态用白上绿前与黄上蓝前表达后的等价 code。

每个 fixture 都要验证：

- code 与参考工具在同一 scheme、buffer、朝向下相同；
- 将 code 按项目的目标交换语义回放后可解释全部未复原块；
- 不漏掉 flip/twist；
- 不重复输出已经解决的 target。

---

## 7. 生成器页面与 Next

### 7.1 BLD 专属区域

选择 BLD 后，在当前 scramble 上方或同一容器中显示：

```text
筛选条件 [不筛选 ▼]                                [Next]

R U2 ...

Solving code
角：AB CD
棱：EF GH IJ
```

要求：

- filter select 只在 `canReplaceScramble` 时可改；
- 改 filter 后立即生成下一条匹配打乱，或明确要求点 Next；
- 为与 csTimer 参考交互一致，Phase 5 采用“选择只更新条件，点击 Next 才生成”；
- 当前 code 与当前 scramble 同时 loading、同时 ready、同时替换；
- BLD observation/solving 时 scramble 与 code 可以按现有隐藏策略隐藏，
  但记录中仍保留；
- error 状态显示稳定错误和重试按钮。

### 7.2 Next 与 Reset 共用重启事务

controller 新增语义明确的方法：

```ts
nextScramble(): void;
```

底层共用：

```ts
restartSession({
  generate: true,
  reason:
    | "reset"
    | "next"
    | "method-change"
    | "filter-change"
    | "settings-save"
    | "settings-cancel",
});
```

打开设置时复用同一清理事务，但传入：

```ts
restartSession({
  generate: false,
  reason: "settings-open",
});
```

这一步只放弃并清空当前局，不在 dialog 背后用旧设置浪费一次打乱生成。
保存或取消关闭 dialog 后，再用 `generate: true` 生成新局。

必须一次完成：

1. 使旧 scramble job 失效；
2. 取消 transition、pending solved、pending slice timers；
3. 清空 pending slice event；
4. 重置 logical tracker；
5. 用 active/new BLD snapshot 重建固定朝向 mapper；
6. 重置 player，但保留新 fixed orientation；
7. 清空 scramble tokens、偏差、抵消、观察和 solving timing；
8. 清空旧 solving code；
9. 设置 `scrambleLoadState = "generating"`；
10. 发起一条新 BLD 生成请求。

Next 与 Reset 的用户可见差异只有按钮文案和诊断 reason。
不允许复制两套近似 reset 代码。

---

## 8. Session 与 controller

### 8.1 Session 增量

```ts
export interface BldSessionData {
  settings: BldSettingsV1;
  scrambleFilter: BldRecordScrambleFilter;
  solveCode: BldSolveCode;
  orientation: ResolvedFixedOrientation;
}

export interface SolveSession {
  // 现有字段
  bld: BldSessionData | null;
}
```

`cloneSession()` 必须深拷贝 code arrays、settings 和 orientation maps。

不使用一组分散的可选字段：

```text
bldCode?
bldBuffer?
bldUp?
bldFront?
```

因为它们可能形成不完整组合。`bld === null` 或完整 `BldSessionData`
更容易建立不变量。

### 8.2 方法切换

`setMethod("bld")` 不能只改一行 method：

```text
确认 canConfigure
  -> 取消当前普通打乱
  -> 复制 App 已保存的 BLD settings
  -> resolve fixed orientation
  -> 初始化 player 与 Bluetooth mapper
  -> 生成 BLD scramble + code
```

从 BLD 切回 CFOP：

- 清除 BLD session data；
- mapper 回到 CFOP identity；
- player 回到 CFOP 默认显示；
- 使用现有 cubing.js `333` 生成普通打乱；
- 不把上局 BLD code 带进 CFOP record。

### 8.3 打乱正确性

用户输入打乱时的处理顺序：

```text
input
  -> 如果是蓝牙，先映射到 fixed orientation
  -> tracker.applyMove(logical move)
  -> scramble matcher 比较 logical token
  -> 所有 token 完成
  -> tracker.matchesScramble(displayed logical scramble)
  -> inspection
```

BLD 不允许使用“物理白上绿前 scramble”去匹配“黄上蓝前输入”。
显示 scramble 本身就是黄上蓝前坐标下的目标。

### 8.4 CFOP analyzer 守卫

BLD：

- 不创建 `CfopAnalyzer`；
- 不调用 initialize/update/finish；
- 不建立 `cfopInitialState`；
- 不要求 `activeCfopCrossColors`；
- 完成时不得报“CFOP 分析器未初始化”。

controller 的公共完成流程改为：

```text
finishSolve
  -> 冻结最终时间与 moves
  -> createRecordForMethod
       -> createCfopSolveRecord
       -> createBldSolveRecord
  -> onRecordCreated
  -> restart/generate next
  -> repository.save
```

Roux 仍未开放，若未来意外进入 unsupported method，抛出明确 exhaustive error，
不允许回退成 CFOP。

---

## 9. 盲拧计时

### 9.1 保留动作时间轴语义

现有：

```text
inspectionMs
  = 完成打乱到第一步 solving 动作

durationMs
  = 第一步 solving 动作到结束

TimedMove.tMs
  = 相对第一步 solving 动作
```

这些字段已经被真实时间 Replay 使用，不能把 BLD 的观察时间直接塞进
`durationMs`，否则第一步 `tMs = 0` 与总时长不再属于同一时间轴。

新增统一结果字段：

```ts
resultTimeMs: number;
```

写入规则：

```text
CFOP completed:
  resultTimeMs = durationMs

BLD completed:
  resultTimeMs = inspectionMs + durationMs

DNF:
  仍保存实际 elapsed resultTimeMs，
  但主要成绩文案继续显示 DNF
```

旧记录读取 fallback：

```text
缺少 resultTimeMs
  -> resultTimeMs = durationMs
```

### 9.2 Live timer

`TimerDisplay` 改为 method-aware：

```text
CFOP inspection:
  now - inspectionStartedAt

CFOP solving:
  now - solveStartedAt

BLD inspection:
  now - inspectionStartedAt

BLD solving:
  now - inspectionStartedAt
```

BLD 从 inspection 切到 solving 时数字不能跳回 0。
标签统一显示“总时间”。

### 9.3 完成与 DNF

正常完成：

```text
inspectionMs = firstMoveAt - inspectionStartedAt
durationMs   = finalMoveAt - firstMoveAt
resultTimeMs = finalMoveAt - inspectionStartedAt
```

BLD 在 inspection 期间点击 DNF：

```text
durationMs = 0
resultTimeMs = dnfClickAt - inspectionStartedAt
```

BLD 在 solving 期间点击 DNF：

```text
durationMs = dnfClickAt - firstMoveAt
resultTimeMs = dnfClickAt - inspectionStartedAt
```

使用同一个 effective clock 基准，不能把 device-fitted effectiveAt 和
`performance.now()` 无说明混加。若 DNF 没有设备事件时间，只能以 host click
结束，并在 diagnostics 记录 `dnf-ended-by-host-clock`。

---

## 10. 记录契约与兼容

### 10.1 可判别记录

将当前单一 `SolveRecord` 拆为：

```ts
export interface SolveRecordBase {
  id: string;
  method: "cfop" | "bld";
  outcome?: SolveOutcome;
  input: SolveInputMetadata;
  scramble: string;
  solutionAlg: string;
  inspectionMs: number;
  durationMs: number;
  resultTimeMs: number;
  pauseDurationMs: number;
  pauseThresholdMs: number;
  timingEstimateVersion: 1;
  pauses: SolvePause[];
  moves: TimedMove[];
  steps: SolveStep[];
  diagnostics: string[];
  completedAt: string;
}

export interface CfopSolveRecord extends SolveRecordBase {
  method: "cfop";
  analysisVersion: 2;
  // 保留当前 pause、steps、cross frame、AI 等字段
}

export interface BldRecordSnapshot {
  version: 1;
  codeScheme: "chichu";
  solveCode: BldSolveCode;
  edgeBuffer: EdgeBufferSticker;
  cornerBuffer: CornerBufferSticker;
  orientation: FixedOrientation;
  scrambleFilter: BldRecordScrambleFilter;
}

export interface BldSolveRecord extends SolveRecordBase {
  method: "bld";
  bld: BldRecordSnapshot;
  steps: [BldAllStep];
}

export type SolveRecord =
  | CfopSolveRecord
  | BldSolveRecord;
```

step id 扩展为：

```ts
export type BldStepId = "all";
export type SolveStepId =
  | CfopStepId
  | BldStepId
  | "full-solve";

export interface BldAllStep extends SolveStep {
  id: "all";
  label: "All";
}
```

BLD 不伪造：

- `detectedCfopCrossColor`；
- `cfopFrameId`；
- CFOP 七阶段 steps；BLD 只保存唯一一段真实 `all` step；
- Cross/XCross candidate；
- CFOP 七阶段 table；
- AI CFOP comparison。

`pauses` 仍由现有 `analyzeSolveTiming()` 从 `moves` 生成，因为 BLD 的进度条
要求与 CFOP 相同，需要继续显示黄色停顿区段。这只是动作时间轴数据，
不代表 Phase 5 已实现盲拧阶段分析。

### 10.2 为什么保存 settings snapshot

Replay 必须忠实解释历史记录。
如果用户今天用黄上蓝前、UF/UFR buffer，明天改为白上红前，
昨天的 code 仍应保持原值。

因此：

- record 读取保存时 snapshot；
- Replay 不从当前 `AppSettingsV2.methods.bld` 重算历史 code；
- code 本身也保存，不依赖未来算法版本重新计算；
- `BldSolveCode.version` 和 `BldRecordSnapshot.version` 分开版本化。

### 10.3 Repository normalizer

`LocalSolveRepository.normalizeRecord()` 先按 method 分支：

```text
method === "cfop" 或旧记录缺少可判别字段
  -> 走现有 CFOP timing 修复
  -> 补 resultTimeMs = durationMs

method === "bld"
  -> 验证 bld.version、code、buffer、orientation、resultTimeMs
  -> 字段不完整则拒绝该损坏记录并给 diagnostics/读取错误
```

同一 object store key/index 未改变，因此不需要只为新增普通字段升级
IndexedDB `DATABASE_VERSION`。只有 object store 或 index 结构变化时才升级。

`saveAiAnalysis()` 只接受 `CfopSolveRecord`；对 BLD id 返回明确“不支持该记录类型”，
不能把 AI 字段写进 BLD。

---

## 11. 历史与盲拧复盘

### 11.1 历史列表

新增统一 helper：

```ts
export function getResultTimeMs(record: SolveRecord): number;
export function formatSolveResult(record: SolveRecord): string;
```

规则：

- completed CFOP：显示原复原时间；
- completed BLD：显示观察 + solving 的总时间；
- DNF：显示 `DNF`；
- history table 不直接读取 `record.durationMs`。

### 11.2 BLD 复盘信息

`ReplayPage` 先按 method 选择成绩与附加信息，但 CFOP 和 BLD 共用下方的真实动作
回放区域。BLD 的成绩与附加信息只显示：

```text
总时间  1:23.45

Scramble
R U2 ...

Solving code
角：AB CD
棱：EF GH IJ

Replay
[动作列表]
[真实时间进度条]
[上一步] [播放/暂停] [下一步] [0.25× ... 2×]
```

不显示：

- 单独观察时间；
- 单独复原时间；
- CFOP 七阶段 table；
- pause/inspect/execute/TPS；
- Cross/XCross 按钮；
- AI 比较；
- buffer；
- 固定朝向；
- 筛选命中详情。

buffer 与固定朝向仍保存在 record 中，只是本阶段不显示。

### 11.3 `all` step 与真实动作回放

BLD 必须与 CFOP 使用同一套回放能力：

- 创建现有 `ReplayController`；
- 挂载 `ReplayCubeViewer`；
- 显示 `ReplayMoveList`；
- 显示可点击、可拖动的 `ReplayTimeline`；
- 显示播放/暂停、上一步、下一步和倍速 `ReplayControls`；
- 使用 `buildReplaySegments()` 和 `realTimeToCubingTime()` 保持真实动作间隔；
- 保留黄色 pause markers；
- Replay 使用 record 中保存的 fixed orientation 初始化 player；
- 不从当前 App 设置读取朝向。

BLD 暂时不分阶段，但必须保存且只保存一段：

```ts
const allStep: BldAllStep = {
  id: "all",
  label: "All",
  startMoveIndex: 0,
  endMoveIndex: moves.length,
  startMs: 0,
  endMs: durationMs,
  durationMs,
  inspectMs: pauseDurationMs,
  executeMs: Math.max(durationMs - pauseDurationMs, 0),
  moveCount: moves.length,
  skipped: false,
  completion: outcome === "completed" ? "completed" : "incomplete",
};
```

语义：

- `all` 覆盖从第一步 solving 动作到完成/DNF 的完整动作时间轴；
- observation 仍只计入 BLD `resultTimeMs`，不插入动作回放时间轴；
- 这与 CFOP Replay 一样从第一步动作的 `tMs = 0` 开始；
- 因此页面顶部总时间可能大于进度条总时长，差值正是 observation；
- `ReplayStepList` 在 BLD 页面不显示，避免把唯一 `All` 行包装成阶段分析；
- `all` step 仍供 `ReplayController.currentStepIndex`、进度条 step marker、
  数据校验和未来扩展使用；
- DNF 的 `durationMs` 保留点击 DNF 前的无动作尾段，回放进度条也与当前
  CFOP DNF 行为一致；
- CFOP 七阶段、进度条与动画实现保持原样。

这里的 `All` 是真实的全 solving 段，不是伪造七条 CFOP steps。

### 11.4 DNF 文案

BLD DNF 的主成绩仍显示 `DNF`。
本阶段不额外显示其数值总时间，但 `resultTimeMs` 必须保存，便于未来统计和审计。

---

## 12. 文件改动范围

建议新增：

```text
src/orientation/
  fixedOrientation.ts
  fixedOrientation.test.ts

src/bld/
  bldTypes.ts
  bldPieceOrder.ts
  chichuScheme.ts
  bldEncoder.ts
  bldEncoder.test.ts
  bldStateFilter.ts
  bldStateFilter.test.ts
  bldScrambleWorker.ts
  bldScrambleClient.ts
  bldScrambleClient.test.ts

src/solve/
  BldGeneratorPanel.tsx
  BldSolveCode.tsx
  NextScrambleButton.tsx

src/replay/
  BldReplayPage.tsx

src/records/
  createBldSolveRecord.ts
```

建议修改：

```text
src/types/records.ts
src/types/session.ts
src/settings/appSettings.ts
src/settings/appSettingsRepository.ts
src/settings/appSettings.test.ts
src/settings/SettingsDialog.tsx
src/session/SolveSession.ts
src/session/solveSessionController.ts
src/session/solveSessionController.test.ts
src/input/bluetoothFaceMapper.ts
src/input/bluetoothFaceMapper.test.ts
src/cube/cubingPlayerAdapter.ts
src/app/App.tsx
src/solve/MethodSelect.tsx
src/solve/SolvePage.tsx
src/solve/ScrambleDisplay.tsx
src/solve/TimerDisplay.tsx
src/records/createSolveRecord.ts
src/records/LocalSolveRepository.ts
src/records/LocalSolveRepository.test.ts
src/records/solveResult.ts
src/history/HistorySidebar.tsx
src/replay/ReplayPage.tsx
src/styles/global.css
```

不应修改：

```text
src/input/bluetooth/moyuAiV10Protocol.ts 的加密、packet counter 与设备时钟拟合
src/replay/replayController.ts 的 CFOP 真实时间映射
src/cfop/ 的七阶段检测公式
src/analysis/ 的 Cross/XCross 求解语义
server/deepseekProxy.ts
```

若实现中发现必须修改“不应修改”列表，先记录原因并重新评估边界，
不要顺手把 BLD 坐标改造扩展成无关重构。

---

## 13. 测试计划

### 13.1 设置与迁移

1. V1 设置迁移后保留 AI 和 CFOP 底色。
2. V2 正常保存并重新读取完整 BLD 设置。
3. 未知 scheme 回退为 `chichu`。
4. 非法 edge/corner buffer 被 normalizer 拒绝或回退。
5. 朝上等于朝前时不能保存。
6. 朝前为朝上对面色时不能保存。
7. 每个朝上颜色恰有四个合法朝前颜色。
8. 所有 24 个合法方向都能 normalize。
9. repository 写失败时 App 和 controller 均保留旧设置。
10. 点击设置时无确认立即放弃当前局并使旧异步结果失效。
11. 打开设置时不在 dialog 背后生成一条使用旧设置的打乱。
12. 保存成功后立即 Reset，并按新设置显示新的 scramble/code。
13. 保存失败时原局不恢复，dialog 保持打开，内存仍使用旧设置。
14. 取消或 Esc 后按旧设置 Reset 并生成新局，原局不恢复。
15. 从历史 Replay 打开设置时先关闭 selected record，保存后新打乱直接可见。

### 13.2 固定朝向

1. 白上绿前得到 identity。
2. 黄上蓝前得到唯一合法映射。
3. 24 种 up/front 组合各自得到唯一 center state。
4. 同一 face map 的正反转换互为逆。
5. BLD Reset 后仍保持当前 fixed orientation。
6. 切回 CFOP 后恢复现有默认显示和 identity mapper。
7. Manual scramble 不被额外旋转。
8. 生成 scramble 不包含为了显示而注入的 `x/y/z`。

### 13.3 蓝牙坐标

以黄上蓝前为固定 fixture：

1. 设备黄色中心面的动作映射为 logical `U`。
2. 设备蓝色中心面的动作映射为 logical `F`。
3. 六个面及 `'`、`2` amount 全部保持正确。
4. 先固定朝向再执行 `M2`，动态中心映射正确更新。
5. `M/S/E` 及逆向动作之后可恢复初始固定映射。
6. 两个 simultaneous outer events 的 canonical 结果仍为正确 `M/S/E`。
7. 动画接收 mapped outer moves，record 接收 canonical slice move。
8. Reset 恢复本局初始映射，不恢复错误的 identity。
9. CFOP 现有 mapper 测试无回归。

### 13.4 筛选生成

1. `none` 返回可解析、非 solved 打乱。
2. `edges-solved` 的全部 EDGES piece/orientation 已复原。
3. `edges-solved` 至少有一个 CORNERS target 未复原。
4. `corners-solved` 的全部 CORNERS piece/orientation 已复原。
5. `corners-solved` 至少有一个 EDGES target 未复原。
6. 第一候选不满足时确实继续生成。
7. solved 候选被拒绝。
8. parser error 被拒绝并继续。
9. 达到最大尝试次数返回稳定错误。
10. 新 job 到来后旧 worker 响应被忽略。
11. Next 连点不会把旧 scramble/code 覆盖到新局。
12. filter 与返回结果一起保存，不能只读 UI 当前值。

### 13.5 彳亍编码

1. solved 状态角、棱均显示已复原。
2. 完整 scramble 与参考 fixture 一致。
3. 棱全复原时 edge code 为空/已复原，corner code 正确。
4. 角全复原时 corner code 为空/已复原，edge code 正确。
5. 改 edge buffer 后只按新 buffer 重新编码。
6. 改 corner buffer 后只按新 buffer 重新编码。
7. 外部 cycle break 顺序稳定。
8. 原地翻棱不丢失。
9. 角扭不丢失。
10. parity case 正确。
11. 同一 scramble、同一设置始终生成相同 code。
12. code 与 scramble 在同一次 state commit 中出现。

### 13.6 Controller 与计时

1. `setMethod("bld")` 生成 BLD scramble/code。
2. BLD 不创建或 finish CFOP analyzer。
3. BLD 完成不会报 CFOP analyzer 未初始化。
4. 第一动作将 inspection 切为 solving，但 live timer 不回 0。
5. completed BLD `resultTimeMs = inspectionMs + durationMs`。
6. completed CFOP `resultTimeMs = durationMs`，现有数据不变。
7. BLD inspection DNF 保存 observation elapsed。
8. BLD solving DNF 保存 observation + solving elapsed。
9. Next 与 Reset 都清理 timers、pending slice、旧 code 和旧 worker job。
10. BLD method change、settings snapshot 与 filter 没有串局。
11. scramble matcher 只比较 fixed-coordinate moves。
12. 黄上蓝前蓝牙输入可以正确完成页面所示打乱。
13. settings-open 使用同一 restart 清理事务但不生成打乱。
14. settings-save/settings-cancel 会分别使用新/旧设置立即生成新局。
15. settings-open 同时关闭 App 当前 Replay，生成后不会被旧记录窗口遮挡。

### 13.7 记录与复盘

1. BLD record 保存 code scheme、code、双 buffer、orientation、filter。
2. BLD record 不含 CFOP frame 或七阶段 steps，只含唯一 `id: "all"` step。
3. 旧 CFOP record 缺少 `resultTimeMs` 时补为 `durationMs`。
4. BLD 历史显示总时间。
5. CFOP 历史仍显示 solving 时间。
6. BLD 成绩区域只显示一个总时间、scramble 和 solving code。
7. BLD Replay 不显示 buffer 和 orientation。
8. BLD Replay 创建与 CFOP 相同的 `ReplayController`。
9. BLD Replay 显示相同的 3D 动画、动作列表、进度条和播放控制。
10. 拖动、点动作、上一步、下一步、倍速和播放结束行为与 CFOP 一致。
11. BLD `all` step 覆盖 `0..durationMs`，moveCount 等于记录动作数。
12. BLD pause markers 继续由 `record.pauses` 显示。
13. BLD Replay 不显示 `ReplayStepList`、Cross/XCross 或 AI UI。
14. BLD Replay 使用 record orientation，而不是当前设置。
15. 更改当前设置后重开旧 BLD record，code、朝向与结果不变。
16. 损坏的 BLD snapshot 不会导致整个历史列表崩溃。
17. `saveAiAnalysis()` 拒绝 BLD record。

### 13.8 回归与静态验证

实现完成后运行：

```powershell
npm.cmd test
npm.cmd run build
git diff --check
```

并人工覆盖：

- 键盘完成一局 CFOP；
- 蓝牙完成一局 CFOP；
- 键盘完成一局完整 BLD；
- 蓝牙用非白上绿前固定朝向完成一局 BLD；
- 分别生成“棱块全复原”和“角块全复原”；
- 在每种 filter 下连续点击多次 Next；
- BLD 观察中 DNF、solving 中 DNF；
- inspection、solving 中分别打开设置并确认当前局立即被放弃；
- 从历史 Replay 中打开设置并确认 Replay 立即关闭；
- 保存新 BLD 设置后确认直接显示使用新设置生成的 scramble/code；
- 取消设置后确认使用旧设置生成新局而不是恢复原局；
- BLD 回放逐项操作动作列表、进度条、播放/暂停、逐步和倍速；
- 刷新浏览器后设置和历史仍可读取；
- 打开旧 CFOP、completed/DNF、AI 分析记录；
- 相机拖动、M/S/E 合并、蓝牙掉包诊断无回归。

---

## 14. 实现顺序

### 14.1 数据契约与迁移

1. 定义颜色、buffer sticker、BLD settings 和 BLD record 类型。
2. 增加 V1 -> V2 设置迁移。
3. 增加 `resultTimeMs` 与旧记录 fallback。
4. 先完成 repository/settings 单测。

### 14.2 固定朝向基础

1. 枚举 24 个中心朝向。
2. 产生 rotation alg、颜色表和 face map。
3. 覆盖全部合法/非法方向测试。
4. 此时还不接 UI。

### 14.3 蓝牙与 player 接线

1. mapper 支持注入/reset 初始映射。
2. 保留动态 `M/S/E` 更新。
3. player 支持独立 orientation setup。
4. 验证白上绿前无回归，再验证黄上蓝前。

### 14.4 Encoder

1. 建立 Reid order 到 BLD piece order adapter。
2. 实现彳亍 scheme 与 buffer 处理。
3. 覆盖 cycles、breaks、flip/twist、parity fixtures。
4. 与 csTimer 参考输出做离线交叉验证。

### 14.5 筛选生成器

1. 实现纯 KPattern filter。
2. 接入 `cube-solver` corners/edges candidate source。
3. 放入独立 worker。
4. 完成 job id、上限、错误和 stale result 测试。
5. 原子返回 scramble + code。

### 14.6 Controller method 分流

1. 引入已保存/active BLD settings snapshot。
2. 方法切换时重启相应 generator。
3. 抽取公共 restart/Next/Reset/settings-open/settings-close 事务。
4. 拆分 CFOP/BLD record builder。
5. 接入 method-aware timing。

### 14.7 UI

1. 解禁 MethodSelect 的 BLD。
2. SettingsDialog 增加五个 BLD select。
3. 增加 BLD filter、Next 和 code 显示。
4. 增加连续总时间显示。
5. 设置按钮接入“打开即放弃；保存/取消后 Reset”生命周期。
6. App 在 settings-open 时清空 selected record，保证新打乱可见。
7. 补齐 loading/error/aria 状态。

### 14.8 记录与复盘

1. 保存完整 BLD snapshot。
2. 创建唯一 `all` step，并保存 pause/timeline 数据。
3. 历史改用 `formatSolveResult()`。
4. 让 BLD 复用 `ReplayController`、viewer、moves、timeline 与 controls。
5. 保证 BLD 不构建 CFOP step table、Cross/XCross 或 AI analysis。

### 14.9 验收

1. 单测、build、`git diff --check`。
2. 人工执行键盘/蓝牙、三种 filter、多个朝向。
3. 对比页面 scramble、tracker、code、record 的坐标一致性。
4. 核对改动未回退 Phase 4 提交 `6eddb05`。

---

## 15. 完成标准

满足以下全部条件才算 Phase 5 完成：

1. `MethodSelect` 中 BLD 可选择，Roux 仍禁用。
2. 选择 BLD 后自动获得一条 BLD scramble 和对应 solving code。
3. BLD 设置中的编码、棱 buffer、角 buffer、朝上和朝前全部使用 select。
4. 编码 select 暂时只有彳亍编码。
5. 朝上/朝前组合始终是 24 个合法 cube orientation 之一。
6. 运行时没有独立硬编码忽略玩家 fixed orientation。
7. 当前局使用生成 scramble 时的 BLD 设置快照。
8. 点击设置时无确认立即放弃当前局，旧 worker/timer/input pending 全部失效。
9. 从历史 Replay 打开设置时，App 立即清空 selected record 并关闭旧 Replay。
10. SettingsDialog 打开期间不在背后生成使用旧设置的新打乱。
11. 设置保存成功后立即 Reset，并按新设置直接显示新的 scramble/code。
12. 设置保存失败时不恢复原局，也不提前采用未保存设置。
13. 取消设置后按旧设置 Reset 生成新局，不恢复打开设置前的局。
14. filter 支持不筛选、棱块全复原、角块全复原。
15. 棱块全复原同时验证全部棱 permutation 与 orientation。
16. 角块全复原同时验证全部角 permutation 与 orientation。
17. 生成器不在主线程执行无界重试。
18. 候选不满足时会继续生成；超过安全上限会给出可恢复错误。
19. scramble、filter、settings snapshot 和 code 原子进入 ready。
20. Manual BLD scramble 也能计算并显示 code。
21. Next、Reset 与 settings lifecycle 共用同一 restart 清理事务。
22. 连续 Next 或打开设置不会显示 stale worker 结果。
23. solving code 覆盖 cycle break、flip/twist 和 parity fixture。
24. code 在同一 scramble/settings 下确定不变。
25. BLD scramble 被直接视为 fixed orientation 坐标下的序列。
26. 键盘输入被视为 fixed orientation 坐标。
27. 蓝牙信号在 matcher/tracker/record 前转换为 fixed orientation 坐标。
28. `M/S/E` 合成后动态中心映射仍正确。
29. 3D BLD solved/scrambled 状态显示用户选定的朝上/朝前颜色。
30. player 动画与 canonical record 不会转不同的面。
31. BLD 不创建、更新或 finish CFOP analyzer。
32. BLD 完成不再依赖 CFOP record builder。
33. BLD live timer 从 observation 到 solving 连续，不在第一步归零。
34. BLD `resultTimeMs` 包含 observation + solving。
35. CFOP `resultTimeMs` 仍等于现有 duration，不包含 observation。
36. TimedMove 与 Replay 使用的 `durationMs` 基准没有被破坏。
37. BLD record 保存 solving code、双 buffer、fixed orientation 和生成 filter。
38. BLD record 固定保存且只保存一段 `id: "all"` 的 step。
39. `all` step 覆盖 `0..durationMs`，动作数和完成状态与 record 一致。
40. BLD record 保存与 CFOP timeline 相同语义的 pauses。
41. 更改当前设置后打开旧记录，历史 code、朝向和动画不变。
42. BLD 历史显示总时间或 DNF。
43. BLD 成绩区域只显示一个总时间、scramble 和 solving code。
44. BLD 复盘不显示 buffer 和 fixed orientation。
45. BLD 复盘创建并复用现有 `ReplayController`。
46. BLD 复盘显示与 CFOP 相同的 3D 动画、动作列表、真实时间进度条和控制器。
47. BLD 的播放/暂停、逐步、动作定位、拖动和倍速行为与 CFOP 一致。
48. BLD 复盘不显示 `ReplayStepList`、Cross/XCross 或 AI 区域。
49. 旧 CFOP 历史和 AI 结果继续可读。
50. CFOP 连续会话、DNF、七阶段、真实回放、蓝牙和相机无回归。
51. `npm.cmd test`、`npm.cmd run build` 和 `git diff --check` 全部通过。

---

## 16. 上游依据与实现时需再次确认的事项

- csTimer BLD Helper 官方说明把功能定义为“生成满足特定条件的打乱”和
  “显示编码”，并说明修改筛选后手动点击 Next Scramble：
  <https://github.com/cs0x7f/cstimer/wiki/BLD-Helper>
- csTimer BLD Helper 当前源码中，corner/edge 各自有 solved/any 筛选，
  并公开了 piece order 与 ChiChu scheme 数据：
  <https://github.com/cs0x7f/cstimer/blob/master/src/js/tools/bldhelper.js>
- 当前项目已经安装的 `cube-solver@2.4.1` 声明 `corners` 和 `edges`
  两种 subset scrambler：
  <https://github.com/torjusti/cube-solver#available-scramble-types>

实现时必须再次确认：

1. `cube-solver@2.4.1` production worker bundle 中 `scramble("corners")`
   与 `scramble("edges")` 的实际 import 形式；
2. 两类 subset scramble 在项目 KPattern 中确实满足预期 filter；
3. cubing.js `0.57.x` 中用于整体 orientation setup 的稳定 API；
4. Moyu 协议 `U/D/L/R/F/B` 与项目标准颜色表之间的既有假设；
5. 彳亍编码的 cycle break 默认顺序和 flip/twist 输出与参考工具一致；
6. csTimer 为 GPL-3.0，Phase 5 只参考公开行为与测试结果，
   不直接复制其实现代码；若要复用任何源码，必须先做许可证决策。

这些事项是实现验证门，不改变本计划的核心约束：

```text
BLD 一切序列共享玩家固定坐标；
打乱必须通过项目 filter 验证；
scramble 与 solving code 原子绑定；
总时间包含观察；
复盘不做阶段分析。
```
