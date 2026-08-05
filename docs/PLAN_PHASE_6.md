# 第六阶段：BLD 三循环阶段检测、玩家复原 code 与复盘接口计划

> 计划基线：`main` 分支，提交 `a4def7f`，2026-07-30 当前干净工作区。
> Phase 6 建立在已完成的 Phase 5 提交 `a786f01` 上，不回退 BLD 固定朝向、
> 筛选打乱、彳亍编码、总时间、IndexedDB 持久化和真实时间回放。
> 本文只定义 Phase 6 的实现方案；本轮不修改业务代码、不安装依赖、不执行构建或测试。

---

## 1. 阶段目标

Phase 6 为 BLD 增加与 CFOP 阶段检测用途相似、但模型完全不同的动态 step
分析：

1. BLD step 数量不固定；玩家每完成一个可识别的三循环，就产生一个 step。
2. 普通 step 按实际三循环的彳亍 code 命名：
   - 棱三循环：`棱CH`；
   - 角三循环：`角GH`；
   - 翻棱、翻角继续按编码器得到的双字母命名，不另写“翻棱”或“翻角”；
   - 奇偶校验固定命名为 `奇偶`；
   - DNF 中最后无法识别的整段固定命名为 `错误`。
3. 检测只看玩家动作产生的净块状态，不识别某套公式，也不要求玩家按生成器给出的
   solving code 顺序复原。
4. 普通三循环从上一个已确认边界开始计算：
   - 至多三个棱发生变化，全部角保持不变；或
   - 至多三个角发生变化，全部棱保持不变。
5. 奇偶是特殊单元：净变化涉及四个块，并且棱、角 encoder 输出都为非空奇数长度。
6. 正确识别一个单元后，下一段才从该边界重新开始；检测器不使用滑动窗口。
7. DNF 时保留错误前已经确认的所有正确单元，并把其后的全部动作合并为一个
   `错误` step，不能在错误尾段中另找看似合法的子三循环。
8. 每条 BLD 记录持久化玩家实际复原 code。
9. completed 记录的玩家 code 全部显示为绿色。
10. DNF 记录先显示玩家在错误前实际完成的绿色 code，再从最后可信状态重新编码，
    用黄色显示推导出的剩余 code。
11. 新 BLD 记录在复盘页面显示动态 step 表；表格结构、列顺序和统计口径与现有
    CFOP step 表保持一致，同时显示带颜色的玩家复原 code 和时间轴标记。
12. BLD step 表下方增加“AI 分析”按钮和文本框；Phase 6 只保留组件与调用接口，
    不请求模型、不保存 AI 结果，按钮保持禁用，文本框保持只读。

本阶段最重要的三个边界是：

```text
生成器 code 是参考，不是检测脚本；
step 边界由净块变化决定，不由公式文本或固定步数决定；
DNF 补全从最后可信状态重新编码，不从错误后的实际状态继续猜。
```

---

## 2. 当前实现基线

| 当前行为 | 现有位置 | Phase 6 变化 |
|---|---|---|
| CFOP 通过固定七阶段 milestone 创建 step | [`cfopProgressTracker.ts`](../src/cfop/cfopProgressTracker.ts)、[`createCfopSteps.ts`](../src/cfop/createCfopSteps.ts) | 保留 CFOP；新增 BLD 专属动态分析器，不把 BLD 塞入七阶段状态机 |
| BLD 记录固定只有一个 `id: "all"` step | [`createBldSolveRecord.ts`](../src/records/createBldSolveRecord.ts) | 新记录改为若干三循环/奇偶 step，DNF 可追加一个错误 step |
| `SolveStep.id` 主要绑定 `CfopStepId` | [`records.ts`](../src/types/records.ts) | 抽出通用 `SolveStepId`，支持稳定且唯一的 BLD step id |
| BLD solving code 已随记录持久化 | [`bldTypes.ts`](../src/bld/bldTypes.ts)、[`createBldSolveRecord.ts`](../src/records/createBldSolveRecord.ts) | 原 code 继续作为“生成 code”；另存玩家实际 code 和 DNF 推导 code |
| 彳亍字母表、buffer、换循环、翻棱/翻角和奇偶编码已存在 | [`bldEncoder.ts`](../src/bld/bldEncoder.ts) | 阶段命名和 DNF 补全必须复用同一编码规则，禁止复制第二套字母表 |
| BLD Replay 有动画、动作、时间轴和控制器，但不显示 step 表 | [`ReplayPage.tsx`](../src/replay/ReplayPage.tsx) | 新 BLD 记录显示 step 表和 BLD AI 占位区 |
| Replay controller 的 `seekToStep()` 只接受 CFOP id | [`replayController.ts`](../src/replay/replayController.ts) | 改为接受通用 step id |
| IndexedDB 保存完整 `SolveRecord` 对象 | [`LocalSolveRepository.ts`](../src/records/LocalSolveRepository.ts) | 直接保存 Phase 6 的新 BLD 记录结构；不设计旧 BLD 记录迁移或 fallback |
| CFOP AI 已有真实 DeepSeek 流程 | [`ReplayAnalysisPanel.tsx`](../src/replay/ReplayAnalysisPanel.tsx) | 不复用其请求逻辑；BLD 只创建独立占位组件 |

Phase 5 明确规定“BLD 暂时不拆分阶段”。Phase 6 只替换这一条临时约束，
其余 Phase 5 坐标、计时、记录和回放语义继续有效。

---

## 3. 检测模型：动态单元，不是固定阶段

### 3.1 BLD step 的定义

BLD step 是从上一个已确认边界到当前动作的完整净变换：

```text
step 0 起点 = solving 第一动作之前的打乱状态

候选 step
  = 上一个已确认边界之后的全部 canonical moves
  = 在 solved delta state 上依次应用这些 moves

候选被接受
  -> 保存 step
  -> 保存当前实际魔方状态为新的可信边界
  -> 清空候选 moves 和 delta state
```

step 数量完全由玩家实际复原决定：

- 某条打乱可以只有角 step；
- 某条打乱可以只有棱 step；
- 棱角 step 可以按玩家实际顺序交错；
- 可以存在零个或一个奇偶 step；
- Phase 6 不预先创建空 step，也不填充固定数量的 skipped step。

### 3.2 为什么不能匹配生成器 code

同一打乱可能有不同的：

- 棱角执行顺序；
- 换循环顺序；
- buffer 处理顺序；
- 三循环公式；
- 奇偶执行位置。

因此以下实现是禁止的：

```text
生成 code = CH AB ...
玩家动作结束
-> 判断下一个期望是否恰好是 CH
```

正确实现是：

```text
玩家候选动作
-> 计算其净 cubie delta
-> 判断是否恰好是一个合法 BLD 单元
-> 用当前记录的 scheme + buffer 对该净效果反向编码
-> 得到该玩家单元自己的名称
```

生成器 code 仍会保存在记录中，供玩家查看和以后 AI 对比，但不参与 step 是否成立的
判断。

### 3.3 使用最终 canonical move 列表分析

BLD 分析应在 `finishSolve()` 中根据最终 `solveMoves` 重建，而不是直接消费尚未稳定的
输入事件：

```text
蓝牙/键盘事件
  -> fixed orientation 映射
  -> M/S/E 合并
  -> R + R 合并为记录中的 R2
  -> finalized solveMoves
  -> BLD analyzer
```

这样可以避免双转合并时先看到 `R`、随后又把 `R2` 当成新增动作的问题，也保证：

- step 的 move index 与 Replay 动作列表完全一致；
- completed 与 DNF 使用同一分析路径；
- 保存前重建得到确定结果；
- 同一条 `SolveRecord.moves` 永远产生同一组 BLD steps。

controller 在进入 observation 前保存 BLD 初始打乱状态；finish 时把以下数据交给分析器：

```ts
interface AnalyzeBldProgressInput {
  initialState: CubeState;
  solvedState: CubeState;
  moves: readonly TimedMove[];
  durationMs: number;
  outcome: SolveOutcome;
  settings: BldSettingsV1;
  pauses: readonly SolvePause[];
}
```

`CubeStateTracker` 可增加只读的 `cloneSolvedState()`，让分析器获得同一 `KPuzzle` 的
solved pattern；不能在每一个 move 上异步重新加载 puzzle。

---

## 4. 普通三循环识别

### 4.1 候选 delta

分析器维护两份状态：

```text
actualState
  = initialState + 已扫描的玩家 moves
  用于在接受 step 时保存“最后可信的实际局面”

segmentDelta
  = solvedState + 上一个边界后的候选 moves
  只表示当前候选动作自身的净效果
```

中心块不属于 BLD 编码对象。检测只比较 `EDGES` 与 `CORNERS` 的：

- `pieces[position]`；
- `orientation[position]`。

一个位置满足以下任意条件，就计为“发生变化”：

```text
pieces[position] !== position
orientation[position] !== 0
```

`CENTERS` orbit 和 center orientation 不进入 changed count，避免合法 `M/S/E`
公式因中心显示方向被误判。

### 4.2 棱单元

一个候选只有同时满足以下条件才是棱 step：

1. `changedEdges` 大于 0 且不超过 3；
2. `changedCorners === 0`；
3. 把候选净变换取逆后交给现有 BLD encoder；
4. 得到的 `edges` 恰好有两个字母；
5. 得到的 `corners` 为空。

第 4、5 条比“只数三个块”更严格。它们排除不能按当前 scheme/buffer 表示为一个
完整双目标单元的状态。

### 4.3 角单元

角 step 使用对称规则：

1. `changedCorners` 大于 0 且不超过 3；
2. `changedEdges === 0`；
3. 对候选净变换取逆并用现有 encoder 编码；
4. `corners` 恰好有两个字母；
5. `edges` 为空。

### 4.4 为什么要编码“候选净变换的逆”

玩家执行的是“解决该 code”的算法效果。把这一效果直接当成打乱状态编码，可能得到
反向字母顺序。

因此命名数据流固定为：

```text
玩家在该 step 中执行的 moves
  -> 计算 moves 的逆序列
  -> 在 solvedState 上应用逆序列
  -> encodeBldState(inverseDelta, activeBldSettings)
  -> 得到玩家刚刚解决的目标 code
```

逆序列使用项目已有 move normalizer 支持的 `U D L R F B M S E`，
不引入第二套 notation parser。实现时可抽取复用
[`correctionCalculator.ts`](../src/scramble/correctionCalculator.ts) 中的逆转逻辑。

### 4.5 翻棱与翻角

Phase 5 encoder 已经把合法翻棱、翻角状态编码为双字母。例如现有 fixture 中：

```text
两棱翻转 -> GH
两角相反扭转 -> GH
```

因此 Phase 6 不写特殊的“翻棱探测器”或“翻角探测器”：

```text
翻棱净效果
  -> changedEdges <= 3
  -> inverseDelta edge code = GH
  -> step label = 棱GH

翻角净效果
  -> changedCorners <= 3
  -> inverseDelta corner code = GH
  -> step label = 角GH
```

这样命名天然服从当前 buffer、彳亍表和以后可能增加的编码方案。

### 4.6 普通 step 的提交

候选被识别后保存：

```ts
interface BldDetectedUnit {
  kind: "edge-cycle" | "corner-cycle";
  edgeTargets: string[];
  cornerTargets: string[];
  startMoveIndex: number;
  endMoveIndex: number;
  completedAtMs: number;
}
```

随后：

1. `actualState` 成为新的 `lastTrustedState`；
2. `lastTrustedMoveIndex` 更新为当前 move index；
3. `segmentDelta` 恢复 solved；
4. 候选 moves 清空；
5. 继续扫描下一个动作。

---

## 5. 奇偶校验识别

奇偶不是普通“至多三个同 orbit 块”的单元。Phase 6 接受的奇偶 signature 为：

1. 棱和角都发生变化；
2. 总 changed cubie 数恰好为 4；
3. 通常表现为两个棱和两个角；
4. inverse delta 经现有 encoder 编码后：
   - edge targets 为非空奇数长度；
   - corner targets 为非空奇数长度；
5. 两个 orbit 的奇偶性相互匹配。

识别成功后只显示：

```text
奇偶
```

记录中仍保存 encoder 得到的全部 edge/corner targets，供以后 AI 分析；当奇偶涉及
buffer 外换循环时，targets 可以多于一个字母。UI step 名称始终不把这些字母拼出来。

奇偶通常靠后或最后出现，但“位置靠后”不是硬编码条件。只要净状态满足完整 signature，
玩家在更早位置完成奇偶也应被识别。

以下状态不能标为奇偶：

- 四个棱变化而角不变；
- 四个角变化而棱不变；
- 总数为四但 encoder 的棱角 target 奇偶性不匹配；
- 只因为当前剩余生成 code 长度为奇数，却没有对应的四块净变化。

---

## 6. 错误尾段与 DNF

### 6.1 不使用滑动窗口

每次识别只检查：

```text
上一个已确认边界 + 此后全部尚未归属的 moves
```

禁止：

- 丢弃候选开头若干动作后再试；
- 从每一个 move 建立一个候选窗口；
- DNF 后离线枚举所有子区间寻找三循环；
- 为了得到更多绿色 step 而做回溯最优切分。

这保证某一步执行错误后，后续动作不会脱离错误上下文，被单独包装成其他 step。

### 6.2 DNF 收尾

扫描所有 moves 后：

- 已接受的单元原样保留；
- 如果最后可信边界后还有动作，则把这些动作全部合并成一个 step：

```text
label = 错误
kind = bld-error
completion = incomplete
start = 上一个正确 step 结束后的第一动作
end = DNF 时刻
```

错误 step 包含：

- 出错公式的所有动作；
- 玩家继续尝试复原的所有动作；
- 玩家发现没有复原并按下 DNF 前的尾部时间。

错误 step 不生成 code token，因为它不是一个被确认的 BLD 单元。

若玩家在 observation 中直接 DNF、没有 solving move，则不伪造一个零动作的错误 step；
记录仍保留 DNF、总时间和原生成 code。

### 6.3 completed 收尾

completed 记录必须满足：

1. 实际最终状态 solved；
2. 所有 moves 都被某个已确认 step 覆盖；
3. 没有 error tail；
4. inferred code 为空。

如果出现“魔方 solved 但仍有未归属动作”，分析器不能静默丢弃动作。记录增加
diagnostic，并把该尾段标为错误；测试必须把这种情况视为分析缺陷。

### 6.4 本阶段的前提

本阶段按用户给定前提工作：玩家在出错前完成的每个 BLD 单元都是正确的完整三循环或
奇偶；一旦某一步执行出错，直到 DNF 的累积净效果不会重新碰巧等于另一个完整合法单元。

Phase 6 不尝试推断玩家“本来想执行哪个公式”，也不从错误动作中恢复意图。

---

## 7. step 数据与计时

### 7.1 通用 step id

现有 `SolveStep` 需要从 CFOP 专属 id 中解耦：

```ts
export type BldStepId = `bld-${number}` | "bld-error";

export type SolveStepId =
  | CfopStepId
  | BldStepId
  | "full-solve";

export type SolveStepKind =
  | "cfop"
  | "bld-edge-cycle"
  | "bld-corner-cycle"
  | "bld-parity"
  | "bld-error";

export interface SolveStep {
  id: SolveStepId;
  kind?: SolveStepKind;
  label: string;
  // 现有 timing/index 字段保持不变
}
```

新 BLD step id 按时间顺序稳定生成：

```text
bld-1
bld-2
bld-3
...
bld-error
```

显示名称可以重复，id 不能使用 `棱CH` 等 label，否则玩家重复执行同一 code 时 React key
和 step seek 会冲突。

### 7.2 动作边界

对于已识别 step：

```text
startMoveIndex = 上一个 step.endMoveIndex + 1
endMoveIndex   = 完成该净单元的动作 index
startMs        = 上一个 step.endMs，第一段为 0
endMs          = 完成动作的 tMs
durationMs     = endMs - startMs
moveCount      = endMoveIndex - startMoveIndex + 1
```

DNF 错误 step 的 `endMs` 使用 record `durationMs`，不是最后一个 move 的 `tMs`，
从而覆盖玩家停止转动到按下 DNF 的时间。

### 7.3 Inspect / Execute

BLD 与 CFOP 共用同一套 step 表字段。本阶段中 BLD step 的 `Inspect` 明确定义为：

```text
Inspect = 该 step 时间范围内检测到的无转动停顿时间
Execute = 该 step.durationMs - Inspect
```

这里的 `Inspect` 只表示停顿时间，不要求判断玩家当时是在回忆字母、辨认块、思考公式
还是做其他事情。它也不包含 solving 开始前的 BLD observation 时间。

具体计算复用 [`timingAnalysis.ts`](../src/records/timingAnalysis.ts) 已得到的 pause 列表：

- pause 的 `beforeMoveIndex` 落在哪个 step，就归该 step 的 `inspectMs`；
- `executeMs = durationMs - inspectMs`；
- 每一行显示的 `Inspect` 等于该 step 所拥有 pause 的 `durationMs` 之和；
- 没有 pause 的 step 显示 `Inspect = 0`、`Execute = durationMs`；
- 所有非 skipped steps 的 `durationMs` 总和等于 record `durationMs`；
- 所有 step move 区间连续、无重叠，并完整覆盖 `record.moves`；
- BLD observation `inspectionMs` 继续只用于 `resultTimeMs`，不塞进第一个 step。

UI 继续使用 CFOP 表中的 `Inspect` 与 `Execute` 列名，不为 BLD 另建“停顿时间”列；
但 BLD 的文案、测试和后续 AI 输入都必须按上述“Inspect 即停顿时间”解释。

---

## 8. 玩家复原 code 与 DNF 补全

### 8.1 保留两种不同用途的 code

新记录明确区分：

```text
generated solve code
  = Phase 5 在生成 scramble 时算出的参考 code
  = 继续保存在 bld.solveCode

player reconstruction code
  = Phase 6 从玩家实际净三循环检测出的 code
  = 保存在 bld.progress.units
```

两者可以不同，且不同不代表玩家错误。

### 8.2 建议的数据契约

```ts
export type BldCodeUnitKind =
  | "edge-cycle"
  | "corner-cycle"
  | "parity";

export type BldCodeUnitSource =
  | "player"
  | "inferred";

export interface BldCodeUnit {
  id: string;
  kind: BldCodeUnitKind;
  label: string;
  edgeTargets: string[];
  cornerTargets: string[];
  source: BldCodeUnitSource;
  stepId?: BldStepId;
}

export interface BldProgressAnalysisV1 {
  version: 1;
  units: BldCodeUnit[];
  trustedThroughMoveIndex: number;
  errorStepId?: "bld-error";
}

export interface BldRecordSnapshot {
  version: 2;
  settings: BldSettingsV1;
  solveCode: BldSolveCode;
  scrambleFilter: BldRecordScrambleFilter;
  progress: BldProgressAnalysisV1;
}
```

`source` 是持久化语义，绿色/黄色是 UI 表现，不能把 `"green"`、`"yellow"` 当 domain
字段保存。

玩家单元按实际完成时间顺序进入 `units`。每个玩家单元通过 `stepId` 与 step 表、动作区间
和时间一一对应。

### 8.3 completed 的 code

completed：

```text
progress.units
  = 所有检测到的玩家单元
  = source: player
  = UI 全部绿色
```

不再把生成器 code 覆盖成玩家 code，也不根据生成器 code 重新排序玩家单元。

### 8.4 DNF 的最后可信状态

DNF 补全不能从 DNF 时的错误局面编码，否则黄色部分会把误操作也当成需要学习的目标。
正确基线是：

```text
lastTrustedState
  = 初始 scramble
  + 所有已经确认的绿色玩家单元
```

随后：

```text
encodeBldState(lastTrustedState, record.bld.settings)
  -> remaining edge targets
  -> remaining corner targets
  -> 按双字母拆成 inferred units
  -> source: inferred
  -> UI 黄色
```

这是“在已有 code 能力上推导补充”，不是对最初生成 code 做字符串删前缀。因为玩家可以
使用不同的三循环顺序，只有重新编码最后可信 cube state 才是可靠的。

### 8.5 把 encoder 输出拆成补全单元

普通 targets 每两个字母组成一个 unit：

```text
edges   = C H A B -> 棱CH、棱AB
corners = G H     -> 角GH
```

如果 edge 和 corner target 数量都是奇数：

1. 分别取出最后一个 edge target 和最后一个 corner target；
2. 两者共同形成一个 `parity` unit；
3. label 固定为 `奇偶`；
4. 其余 targets 继续两两配对。

若只出现一个 orbit 为奇数，说明状态或 encoder 输出违反真实三阶魔方奇偶约束：

- 不崩溃；
- 不伪造奇偶；
- 在 record diagnostics 中写入稳定错误码；
- UI 显示“剩余 code 无法完整推导”。

玩家单元的时间顺序保存在 `units` 和 steps 中；复盘 code 视觉上可以同时提供：

- 按时间排列的玩家单元；
- 分棱/角展示的 code token；
- 奇偶 token。

不能仅把 tokens 分组后丢失玩家真实的执行顺序。

---

## 9. 记录构建与持久化

### 9.1 BLD record builder

[`createBldSolveRecord.ts`](../src/records/createBldSolveRecord.ts) 改为接收已经完成的
BLD analysis：

```ts
createBldSolveRecord(
  session,
  bldAnalysis,
  outcome,
)
```

builder 负责：

1. 把 detected units 转为 `SolveStep[]`；
2. 为 DNF 追加至多一个 error step；
3. 分配 pause timing；
4. 保存 `bld.version: 2` 和 `progress`；
5. 保留生成时的 `solveCode`；
6. 继续保存完整 `moves`、`solutionAlg`、总时间、输入诊断和固定朝向。

检测器只产生 domain 结果，不生成 React class name，不直接访问 repository。

### 9.2 controller 接线

`finishSolve()` 的 method 分支改为：

```text
CFOP
  -> 现有 analyzer rebuild
  -> createSolveRecord()

BLD
  -> analyzeBldProgress(initialState, finalizedMoves, settings, outcome)
  -> createBldSolveRecord()
```

BLD initial state 必须在 scramble 确认完成时保存，与：

- active settings snapshot；
- fixed orientation；
- scramble；
- solving code

属于同一局。Reset、Next、方法切换、打开设置和新打乱必须同时清空该快照。

### 9.3 持久化边界

用户已经删除全部旧 BLD 记录，因此 Phase 6 只实现一种新的 BLD record schema：

```text
bld.version = 2
steps = 动态三循环 / 奇偶 / 错误 steps
bld.progress = 玩家 code 与 DNF 推导 code
```

明确不做：

- `BldRecordSnapshot` V1/V2 union；
- 旧 `id: "all"` BLD step fallback；
- 旧 BLD record normalizer；
- 旧 BLD record 离线重算或迁移；
- Replay 的 legacy BLD 分支。

IndexedDB object store 与 index 没有变化，因此不需要只为对象字段增加而升级
`DATABASE_VERSION`。新结构由 `createBldSolveRecord()` 一次性完整写入。

Phase 6 不修改旧 CFOP timing normalizer，也不把 BLD placeholder 写入
`AiReplayAnalysis`。

---

## 10. 复盘页面

### 10.1 BLD step 表

[`ReplayPage.tsx`](../src/replay/ReplayPage.tsx) 的显示分支改为：

```text
CFOP record
  -> 现有 ReplayStepList
  -> 现有 ReplayAnalysisPanel

Phase 6 BLD record
  -> ReplayStepList（动态 BLD steps）
  -> BldReplayAiPlaceholder
```

BLD 不创建第二套相似表格，而是复用并泛化现有 `ReplayStepList`。表头、列顺序、总计行、
时间格式、TPS 算法、高亮和行状态均与 CFOP step 表保持一致：

| 阶段 | 时间 | Inspect | Execute | 步数 | TPS | 状态 |
|---|---:|---:|---:|---:|---:|---|

其中 BLD 每行：

- `时间 = step.durationMs`；
- `Inspect = step.inspectMs = 当前 step 内的停顿时间`；
- `Execute = step.executeMs = 时间 - Inspect`；
- `步数 = step.moveCount`；
- `TPS` 继续使用现有 `moveCount / durationMs` 口径，与 CFOP 一致。

BLD observation 时间不出现在 step 表的 `Inspect` 中。它继续由 BLD 总时间字段单独参与：

```text
BLD 总时间 = observation inspectionMs + step 表总计时间
```

BLD 行示例：

```text
棱CH
角GH
奇偶
棱AB
错误
```

点击任意非错误 step：

- 暂停播放；
- seek 到 `step.startMs`；
- Replay 当前 step 高亮与时间轴同步。

错误 step 也可定位，方便用户查看出错开始处；它的状态显示为“未完成”或“错误”，
不能显示“等待”。

### 10.2 Replay controller 泛化

`seekToStep()` 改为：

```ts
seekToStep(stepId: SolveStepId): void;
```

`ReplayStepList` 不再把非 CFOP step 排除在定位逻辑之外，而是对所有非 skipped、
可定位 step 统一调用 `seekToStep(step.id)`。

`currentStepIndex` 继续按 `startMs` 查找，不依赖固定七阶段顺序，因此可以直接支持动态
BLD steps。

### 10.3 时间轴标记

现有 [`ReplayTimeline.tsx`](../src/replay/ReplayTimeline.tsx) 已按
`record.steps` 动态绘制标记。Phase 6 保持该实现，只需保证：

- BLD step id 唯一；
- startMs 单调递增；
- BLD record 中不再存在 `all` summary step；
- error step 起点也绘制标记；
- 时间轴只消费 Phase 6 动态 steps。

### 10.4 玩家复原 code

复盘中现有“棱编码/角编码”改成两个明确区域：

```text
生成 code
  棱：...
  角：...

玩家复原 code
  [棱CH 已完成] [角GH 已完成] [奇偶 已完成]
  [棱AB 推导补全] [角CD 推导补全]
```

颜色规则：

- `source: player` -> 绿色；
- `source: inferred` -> 黄色；
- completed 不存在黄色；
- DNF 只有错误前真实完成的单元为绿色；
- `错误` step 不作为绿色或黄色 code token。

不能只靠颜色表达状态。每个 token 同时提供：

- 可见或屏幕阅读器可读的“已完成/推导补全”；
- `aria-label`；
- 区域下方图例。

黄色文字和背景必须达到可读对比度。

### 10.5 AI 占位接口

新增独立组件，例如：

```ts
interface BldReplayAiPlaceholderProps {
  record: SolveRecord;
  onAnalyze?: (
    record: SolveRecord,
  ) => Promise<string>;
}
```

Phase 6 的 App 不传 `onAnalyze`，组件表现为：

```text
[AI 分析（暂未开放）]  // disabled button

[只读 textarea]
“BLD AI 分析功能暂未开放”
```

约束：

- 位于 BLD step 表下方；
- 不读取 DeepSeek key；
- 不调用网络；
- 不调用 `saveAiAnalysis()`；
- 不创建假的 AI 文本；
- textarea 使用只读状态，保留以后填入结果的稳定位置；
- callback 缺失时按钮自然禁用；以后开放功能时不需要重做页面布局。

CFOP 的现有 AI 面板保持原功能，不受该占位组件影响。

---

## 11. 建议新增的 BLD 模块

```text
src/bld/
  bldProgressTypes.ts
  bldProgressAnalyzer.ts
  bldProgressAnalyzer.test.ts
  bldCodeUnits.ts
  bldCodeUnits.test.ts
```

职责建议：

### `bldProgressTypes.ts`

- detected unit；
- progress analysis；
- code unit；
- changed-orbit signature；
- 稳定 diagnostic code。

### `bldProgressAnalyzer.ts`

- 从 finalized moves 重建；
- 维护 actual state、segment delta 和 last trusted state；
- 检测普通棱/角单元与奇偶；
- 不负责 step timing UI。

### `bldCodeUnits.ts`

- 使用现有 encoder 结果创建双字母 units；
- 合并奇数 edge/corner 尾字母为 parity；
- 创建 label；
- DNF 从 last trusted state 推导 inferred units。

字母表、buffer position 和换循环优先级继续只由
[`bldEncoder.ts`](../src/bld/bldEncoder.ts) 拥有。若分析器需要共用更底层函数，应把它们
抽到一个纯 domain 文件并由 encoder 与 analyzer 共同导入，不能复制常量。

---

## 12. 文件改动范围

### 新增

| 文件 | 作用 |
|---|---|
| `src/bld/bldProgressTypes.ts` | BLD 检测与玩家 code 类型 |
| `src/bld/bldProgressAnalyzer.ts` | 动态三循环、奇偶和错误尾段检测 |
| `src/bld/bldProgressAnalyzer.test.ts` | 净状态与分段 fixtures |
| `src/bld/bldCodeUnits.ts` | 双字母配对、parity 合并、DNF 补全 |
| `src/bld/bldCodeUnits.test.ts` | code unit 与颜色来源测试 |
| `src/replay/BldReplayCode.tsx` | 生成 code / 玩家 code 展示 |
| `src/replay/BldReplayAiPlaceholder.tsx` | 禁用的 BLD AI 接口占位 |

### 修改

| 文件 | 修改 |
|---|---|
| `src/bld/bldTypes.ts` | 增加 Phase 6 BLD progress/code unit 类型或导出 |
| `src/bld/bldEncoder.ts` | 暴露安全复用的纯编码入口；不改变现有输出 |
| `src/cube/cubeStateTracker.ts` | 提供同一 KPuzzle 的 solved state 快照 |
| `src/types/records.ts` | 通用 step id/kind，直接替换为 Phase 6 BldRecordSnapshot |
| `src/session/solveSessionController.ts` | 保存 BLD initial state；finish 时重建 BLD analysis |
| `src/records/createBldSolveRecord.ts` | 动态 steps、progress、DNF inferred code |
| `src/replay/replayController.ts` | 通用 `seekToStep` |
| `src/replay/ReplayStepList.tsx` | 支持 BLD label、错误状态和通用 seek |
| `src/replay/ReplayTimeline.tsx` | 验证并展示 BLD 动态 step 标记 |
| `src/replay/ReplayPage.tsx` | BLD step、彩色 code 与 AI placeholder |
| `src/styles.css` | code token、图例、错误行、AI 占位样式 |

### 重点修改测试

| 文件 | 补充 |
|---|---|
| `src/session/solveSessionController.test.ts` | BLD completed/DNF 分析接线与最终合并 moves |
| `src/records/LocalSolveRepository.test.ts` | 新 BLD progress 写入、读取和刷新保持 |
| `src/replay/replayController.test.ts` | 动态 BLD id seek/highlight |
| `src/replay/replayUtils.test.ts` | 如 timing coverage helper 被抽取则补边界 |

---

## 13. 测试计划

### 13.1 普通棱三循环

1. 一个标准棱三循环只生成一个 step。
2. label 与 inverse delta 的彳亍 pair 一致，例如 `棱CH`。
3. 换用不同算法但净效果相同，得到同一 label。
4. 同一算法中间临时改变多块，不提前结束 step。
5. 完整结束时至多三个棱变化、全部角不变。
6. 重复相同 code 两次得到两个不同 id、相同 label。
7. 不与 generated solve code 前缀相同时仍能识别。

### 13.2 普通角三循环

1. 一个标准角三循环只生成一个 step。
2. label 例如 `角GH`。
3. 中间状态不产生假边界。
4. 棱保持不变。
5. 玩家先角后棱、先棱后角都按真实时间排序。

### 13.3 翻棱与翻角

1. 两棱翻转 fixture 得到普通双字母棱 step。
2. 两角相反扭转 fixture 得到普通双字母角 step。
3. label 不显示“翻棱”或“翻角”。
4. 改 buffer 后名称随现有 encoder 改变。
5. 改 fixed orientation metadata 但保持同一 canonical state 时名称不变。

### 13.4 奇偶

1. 两棱加两角净变化且两个 code 均为奇目标时得到一个 `奇偶`。
2. 记录保留 edge/corner target，step label 只显示 `奇偶`。
3. 奇偶在最后可识别。
4. 奇偶在较早位置仍可识别。
5. 四棱变化不被误标为奇偶。
6. 四角变化不被误标为奇偶。
7. 单 orbit 奇数输出产生 diagnostic，不伪造 parity unit。

### 13.5 边界与错误尾段

1. 正确 step 提交后候选窗口重置。
2. 未完成公式不生成 step。
3. DNF 把最后可信边界后的全部 moves 合并为唯一 `错误` step。
4. 错误尾段中看似合法的子区间不会被滑动窗口识别。
5. DNF 后不进行回溯最优分段。
6. error step 从第一条未归属 move 开始。
7. error step 到 DNF duration 结束，而不是最后 move 结束。
8. observation 直接 DNF 不创建零动作错误 step。
9. completed 不允许存在 inferred unit。
10. completed moves 全覆盖；不允许静默丢失尾部动作。

### 13.6 双转、Slice 与 finalized moves

1. 两次 `R` 合并为 `R2` 后分析器只消费最终记录动作。
2. 单独 `R2` 与合并得到的 `R2` 产生相同 delta。
3. 蓝牙同时外层动作合成 `M/S/E` 后，step index 与 record 一致。
4. BLD fixed orientation 映射前后的现有 canonical 约束不变。
5. Replay `solutionAlg` 与分析器输入完全相同。

### 13.7 code 记录

1. completed 的所有 unit 都是 `source: player`。
2. completed UI 全绿。
3. DNF 保留错误前玩家 unit 为 `player`。
4. DNF 从 last trusted state 而不是 DNF state 生成 `inferred`。
5. DNF UI 只有玩家 unit 绿，补全 unit 黄。
6. error step 不生成 code unit。
7. 玩家顺序不同于 generated code 时不做字符串前缀删除。
8. edge/corner 偶数 targets 正确两两配对。
9. 两个 orbit 同为奇数时合成一个 parity unit。
10. 原 `bld.solveCode` 不被玩家 code 覆盖。

### 13.8 timing

1. 每个 step 的 move index 连续、无重叠。
2. 所有 step moveCount 总和等于 `record.moves.length`。
3. 所有 step duration 总和等于 `record.durationMs`。
4. pause 只归属一个 step。
5. 每个 step 的 Inspect 等于该 step 内 pause duration 之和。
6. 没有 pause 的 step 满足 `Inspect = 0`。
7. 每个 step 都满足 `Execute = duration - Inspect`。
8. step Inspect 总和等于 `record.totalInspectMs`。
9. step Execute 总和等于 `record.totalExecuteMs`。
10. observation 不进入第一个 BLD step 的 Inspect。
11. DNF 最后停止转动到按下按钮的时间落入 error step。

### 13.9 持久化

1. 新 BLD record 保存并刷新后 steps、units、source、targets 不变。
2. 新 BLD record 固定包含 `bld.version: 2` 与完整 progress。
3. BLD record 不再创建 `id: "all"` step。
4. Repository 不包含旧 BLD schema fallback 或迁移分支。
5. 旧 CFOP record 读取行为不受 BLD schema 替换影响。
6. 不升级 IndexedDB object store 也能保存新的 BLD 对象。
7. `saveAiAnalysis()` 的现有 CFOP 行为不变，BLD placeholder 不调用它。

### 13.10 复盘 UI

1. Phase 6 BLD record 显示动态 step 表。
2. BLD 与 CFOP 复用同一个 `ReplayStepList`。
3. BLD 表头严格保持“阶段、时间、Inspect、Execute、步数、TPS、状态”的顺序。
4. BLD Inspect 显示当前 step 的停顿时间。
5. BLD Execute 显示 `step.durationMs - step.inspectMs`。
6. 点击 `棱CH`、`角GH`、`奇偶` 可定位到正确时间。
7. 点击 `错误` 可定位到错误尾段起点。
8. 时间轴标记数量和 active steps 一致。
9. 重复 label 不产生 React key 警告。
10. completed code 全绿且有文字状态。
11. DNF code 绿色/黄色正确且有图例。
12. AI 按钮存在并禁用。
13. AI textarea 存在、只读且不触发保存。
14. CFOP step 与真实 AI 面板无回归。

### 13.11 回归与静态验证

实现完成后运行：

```powershell
npm.cmd test
npm.cmd run build
git diff --check
```

人工覆盖：

- 键盘完成一局多 step BLD；
- 蓝牙完成同类 BLD；
- 玩家使用不同于生成 code 的合法三循环顺序；
- 翻棱、翻角、奇偶各一条；
- 棱-only、角-only filter；
- 首个 step 出错后继续操作再 DNF；
- 完成若干正确 step 后出错再 DNF；
- DNF 后刷新浏览器，颜色、step 和补全 code 保持；
- 打开旧 CFOP completed、DNF 与 AI 历史；
- 逐项操作 Replay seek、拖动、播放、倍速和动作定位。

---

## 14. 实现顺序

### 14.1 数据契约

1. 定义通用 `SolveStepId`、BLD unit、progress 和唯一的新 BLD snapshot。
2. 直接替换旧 BLD snapshot 类型，不增加旧 BLD union 或 fallback。
3. 不改 UI。

### 14.2 纯 code unit

1. 从现有 encoder 输出拆双字母。
2. 实现 parity 奇尾合并。
3. 实现稳定 label。
4. 覆盖偶数、双奇数和非法单奇数 fixture。

### 14.3 BLD progress analyzer

1. 建立 solved segment delta。
2. 实现 changed orbit 统计。
3. 实现 inverse delta 编码。
4. 实现棱、角、翻转/扭转和奇偶检测。
5. 实现 no-sliding DNF error tail。
6. 所有 domain 单测通过后再接 controller。

### 14.4 Controller 与 record builder

1. 保存/清理 BLD initial state。
2. 只消费 finalized `solveMoves`。
3. 创建动态 steps 和 timing。
4. completed 保存 player units。
5. DNF 从 last trusted state 保存 inferred units。

### 14.5 Replay 泛化

1. 泛化 step id 与 `seekToStep()`。
2. Phase 6 BLD record 打开 `ReplayStepList`。
3. 添加 code tokens、颜色、状态文字和图例。

### 14.6 AI 占位

1. 增加独立 BLD placeholder 组件。
2. 定义可选 callback。
3. App 不传 callback。
4. 验证无网络、无 repository 写入。

### 14.7 验收

1. 运行单测、build、`git diff --check`。
2. 人工执行 completed、DNF、翻转/扭转、奇偶和不同 code 顺序。
3. 刷新验证 IndexedDB。
4. 回归 CFOP、固定朝向、M/S/E、总时间和 Replay。

---

## 15. 完成标准

满足以下全部条件才算 Phase 6 完成：

1. BLD step 数不固定。
2. 每个正确棱三循环生成一个 step。
3. 每个正确角三循环生成一个 step。
4. 棱 step 使用 `棱XX` 命名。
5. 角 step 使用 `角XX` 命名。
6. 翻棱继续用棱双字母命名。
7. 翻角继续用角双字母命名。
8. 奇偶固定命名为 `奇偶`。
9. 错误尾段固定命名为 `错误`。
10. 检测基于净 cubie state，而不是算法字符串。
11. 检测不要求玩家遵循 generated solving code。
12. 普通棱单元至多改变三个棱且不改变角。
13. 普通角单元至多改变三个角且不改变棱。
14. 普通单元必须被现有 encoder 表示为恰好一个双字母 code。
15. 奇偶必须满足四块和跨 orbit 奇目标 signature。
16. 中心 orientation 不导致合法 `M/S/E` 单元误判。
17. 分析器只消费 finalized canonical `solveMoves`。
18. `R + R -> R2` 不会重复计入 delta。
19. 每次只从最后可信边界检查完整候选前缀。
20. 不使用滑动窗口。
21. 不在 DNF 后回溯寻找更多绿色 step。
22. DNF 只有一个错误尾段。
23. error step 覆盖出错后直到按下 DNF 的完整时间。
24. completed 不存在 error tail。
25. 新记录保存玩家实际 code。
26. generated code 与 player code 分开持久化。
27. completed 玩家 code 全部为 `source: player`。
28. completed UI 全绿。
29. DNF 错误前 code 为 `player`。
30. DNF 补全从 last trusted state 重新编码。
31. DNF 不从错误后的实际状态推导补全。
32. DNF 补全 unit 为 `inferred`。
33. DNF UI 只有真实完成部分为绿，推导部分为黄。
34. error step 不伪造 code token。
35. 玩家真实单元顺序可用于以后 AI 比对。
36. step id 唯一且不依赖 label。
37. step move 区间连续、无重叠、全覆盖。
38. step duration 总和等于 solve duration。
39. 每个 BLD step 的 Inspect 都只表示该 step 内的停顿时间。
40. 每个 BLD step 都满足 `Execute = duration - Inspect`。
41. observation 不混入第一个 step 的 Inspect。
42. Phase 6 BLD Replay 显示动态 step 表。
43. BLD 与 CFOP step 表复用相同组件和相同列结构。
44. BLD step 表保持“阶段、时间、Inspect、Execute、步数、TPS、状态”的列顺序。
45. BLD step 可定位和高亮。
46. BLD 时间轴显示动态边界。
47. 新 BLD record 不再包含 `all` step。
48. 实现中不存在旧 BLD schema union、fallback 或迁移分支。
49. BLD step 表下方存在 AI 分析按钮。
50. Phase 6 中 BLD AI 按钮保持禁用。
51. BLD AI 文本框存在且只读。
52. BLD placeholder 不调用网络或 repository。
53. CFOP 七阶段、AI、记录与 Replay 无回归。
54. BLD fixed orientation、筛选打乱、总时间和 M/S/E 无回归。
55. `npm.cmd test`、`npm.cmd run build` 和 `git diff --check` 全部通过。

---

## 16. Phase 6 不做

- 不识别玩家使用了哪一条具体三循环公式；
- 不要求或强制玩家按生成器 code 顺序执行；
- 不评价某个三循环公式是否最优；
- 不从错误尾段猜测玩家意图；
- 不用 AI 修正确定性 step；
- 不开放 BLD AI 请求；
- 不保存 BLD AI 文本；
- 不修改 CFOP 阶段定义；
- 不新增 BLD 记忆/执行双计时；
- 不增加字母对耗时统计；
- 不实现多盲、四盲或五盲；
- 不改变 Phase 5 的固定朝向坐标；
- 不把 center orientation 当作 BLD piece；
- 不设计旧 BLD 记录读取、fallback 或迁移。

Phase 6 最终形成的数据链是：

```text
finalized canonical moves
  -> 从最后边界累计净变换
  -> 合法棱/角双字母或四块奇偶
  -> 动态 BLD steps
  -> 玩家实际 code
  -> DNF 时从最后可信状态补全黄色 code
  -> IndexedDB
  -> Replay step / timeline / code / AI placeholder
```
