# `bldProgressAnalyzer.ts` 判断流程与历史 Bug 复盘

> 分析快照：`main`，提交 `82ae39e`（2026-08-05）。
> 本文关注 [`src/bld/bldProgressAnalyzer.ts`](../src/bld/bldProgressAnalyzer.ts)、它的调用链、测试和本地历史改动痕迹。
> 需要特别说明：该文件在正式 Git 历史中只出现在一个汇总提交里，因此 `git log --follow`
> 无法展示中间版本。下文的演变过程同时参考了本地开发会话留下的逐次补丁、失败测试输出
> 和最终源码；凡是历史版本的函数名，都会明确标成“旧实现”。

## 1. 先给结论

`bldProgressAnalyzer.ts` 的职责不是判断玩家用了哪套公式，而是把一局已经记录完成的
canonical moves 从头重放，在动作序列中找到“从上一个可信状态到当前状态，恰好完成了
一个 BLD 单元”的边界，然后用这个**实际状态转换**给 step 命名。

当前判断同时使用三类证据：

1. **动作段净效果**：上一个边界之后的动作，整体上是否构成一个棱循环、角循环或奇偶；
2. **实际状态转换**：`lastTrustedState -> currentState` 是否能直接解码成两个目标字母；
3. **剩余状态变化**：把前后两个实际 CubeState 分别重新编码后，是否能证明正好消耗了一个
   unit。

初期 Bug 的根因不是编码器偶然算错，而是旧实现把“初始状态推导出的 canonical code
队列”同时当成了：

- 检测边界时的预期进度；
- 无法从玩家动作可靠解码时的兜底标签；
- 测试中的期望答案。

因此只要玩家的实际执行标签与 canonical code 不同，例如实际是 `棱SW`、推导 code 是
`棱SG`，旧选择链就会主动舍弃 `SW`，取队列中的 `SG`。结果“总与推导 code 一致”并非
巧合，而是由候选优先级决定的确定性结果。

修复的关键不是简单删除 encoder，而是删除旧实现中的 `plannedUnits`、
`followingGeneratedOrder`、`plannedProgressCandidate` 这条“预生成答案回退链”，并新增
[`detectBldTransitionCode()`](../src/bld/bldEncoder.ts#L279)，让 step 标签来自玩家实际造成的
前后状态转换。当前保留的状态重编码只描述**玩家动作后的实时剩余状态**，不读取打乱显示时
保存的推荐 code。

---

## 2. 三种容易混淆的 code

理解这个 Bug，首先要把项目里的三种数据分开。

| 名称 | 产生时机 | 用途 | 能否直接决定 step 名称 |
|---|---|---|---|
| 推荐 / generated code | 打乱生成后，由 `encodeBldScramble()` 对初始打乱状态编码 | 解法提示、记录展示 | **不能** |
| 实时剩余状态 code | analyzer 扫描每个玩家动作后，对当前 `actualState` 重新编码 | 判断实际局面是否少了一个 unit、是否向 solved 推进 | 只能作为状态证据，不能作为预设答案队列 |
| 实际转换 code | 比较 `lastTrustedState` 与当前状态，枚举 buffer 的两个 target swap | 表示玩家这一个实际 step 做掉了什么 | **可以** |

推荐 code 与初始时刻的“实时剩余状态 code”通常数值相同，因为二者都调用
[`encodeBldState()`](../src/bld/bldEncoder.ts#L325)，输入又都是同一个初始打乱状态和同一套
BLD settings。即使旧 analyzer 没有直接读取记录里的 `solveCode`，只要它在开始时重新编码
`initialState` 并把结果冻结成计划队列，语义上仍然是在复制推荐答案。

这也是旧实现最隐蔽的地方：变量看起来来自 CubeState，不像在“读取推荐 code”，但它在
时间维度上被冻结于玩家操作之前，随后又被用来命名玩家 step，所以仍然造成了依赖。

---

## 3. analyzer 在整条执行链里的位置

### 3.1 输入不是原始蓝牙事件

BLD analyzer 不在每个输入事件到来时增量提交 step，而是在本局结束时重建：

```text
键盘 / 蓝牙输入
  -> 固定朝向映射
  -> 同时到达的外层转动合并为 M / S / E
  -> 同面两次转动合并为 R2 一类 canonical move
  -> SolveSession.solveMoves
  -> finishSolve(outcome, solveMoves, durationMs)
  -> analyzeBldProgress(...)
  -> detectedSteps + progress.units + diagnostics
  -> createBldSolveRecord(...)
```

双转合并发生在 [`handleTimedSolveInput()`](../src/session/solveSessionController.ts#L751)，蓝牙
slice 合并发生在 [`handleInput()`](../src/session/solveSessionController.ts#L980)。本局结束后，
[`finishSolve()`](../src/session/solveSessionController.ts#L647) 把以下数据交给 analyzer：

- `bldInitialState`：打乱完成、进入观察前保存的 CubeState；
- `tracker.cloneSolvedState()`：相同 KPuzzle 下的 solved 基准；
- 最终 `solveMoves`；
- `durationMs` 和 `outcome`；
- 本局实际使用的 BLD settings。

调用点见 [`solveSessionController.ts:688`](../src/session/solveSessionController.ts#L688)。切换复原
方法会调用 `reset()`，最终清空旧的 `bldInitialState`，避免上一局的可信边界泄漏到下一局；
相关链路在 [`setMethod()`](../src/session/solveSessionController.ts#L259) 和
[`resetRuntime()`](../src/session/solveSessionController.ts#L204)。

### 3.2 输出分两层

[`BldProgressAnalysisResult`](../src/bld/bldProgressTypes.ts#L44) 同时返回：

- `detectedSteps`：供阶段表、时间轴和 replay 跳转使用，包含动作范围与时间范围；
- `progress.units`：供玩家 code 展示使用，区分 `source: "player"` 与
  `source: "inferred"`；
- `diagnostics`：无法正常解释 completed 尾段、DNF 补全失败等非 UI 主路径信息。

`bld-1`、`bld-2` 是稳定 step ID；显示标签可以重复，不能拿标签本身当 ID。

---

## 4. 当前实现维护的状态

主函数从 [`analyzeBldProgress()`](../src/bld/bldProgressAnalyzer.ts#L299) 开始。循环前最重要的
状态如下。

| 变量 | 含义 | 接受一个 step 后如何变化 |
|---|---|---|
| `actualState` | `initialState + 已扫描玩家 moves`，代表真实局面 | 移到 lookahead 后确认的边界状态 |
| `lastTrustedState` | 最后一个已确认 player step 结束后的归一化局面 | 更新为新边界，DNF 补全以它为基线 |
| `segmentDelta` | `solvedState + 上一边界后的候选 moves`，只描述当前动作段的净效果 | 重置为 solved |
| `segmentMoves` | 当前尚未归属 step 的动作文本 | 清空 |
| `segmentStartOffset` | 当前候选段第一动作在 `moves` 中的 offset | 移到边界后一位 |
| `trustedStateUnits` | 最后可信局面的实时剩余 units | 更新为边界局面的重编码结果 |
| `trustedChangedCubies` | 最后可信局面距离 solved 的 changed cubie 数 | 更新为边界值 |
| `lastTrustedCorrectionMoves` | 最后可信局面归一化到固定中心朝向所需的转体 | 更新为边界朝向修正 |

初始化见 [`bldProgressAnalyzer.ts:307-326`](../src/bld/bldProgressAnalyzer.ts#L307)。这里
`trustedStateUnits = stateCodeUnits(initialState)` 只是第一个实时状态快照；当前代码没有再复制
一份永远不变的 `plannedUnits`。

---

## 5. 当前逐动作判断流程

```mermaid
flowchart TD
    A["读取下一个 TimedMove"] --> B["推进 actualState 与 segmentDelta"]
    B --> C["归一化整体朝向"]
    C --> D["从 segmentDelta 生成 direct candidate"]
    C --> E["从 lastTrustedState -> actualState 生成 transition candidate"]
    C --> F["重编码 actualState 的剩余 units"]
    F --> G["检查是否正好消耗一个 state unit"]
    D --> H["按强度和 completed/DNF 规则选择 acceptedCandidate"]
    E --> H
    G --> H
    H -->|"不可信或未推进"| A
    H -->|"接受"| I["lookahead 吞并最多 3 个转体事件"]
    I --> J["生成 player unit 与 bld-N step"]
    J --> K["更新最后可信状态并清空当前 segment"]
    K --> A
    A -->|"扫描结束"| L["处理转体尾段 / completed 诊断 / DNF error"]
    L --> M["DNF 从 lastTrustedState 推导 inferred units"]
```

### 5.1 每个 move 同时推进两份状态

循环在 [`bldProgressAnalyzer.ts:328-332`](../src/bld/bldProgressAnalyzer.ts#L328) 做三件事：

```ts
actualState = actualState.applyMove(move.move);
segmentDelta = segmentDelta.applyMove(move.move);
segmentMoves.push(move.move);
```

`actualState` 回答“玩家现在把整颗魔方变成了什么”；`segmentDelta` 回答“仅看上一个边界
之后这段动作，它的净变换是什么”。二者不能合并，因为前者用于进度和 DNF，后者用于判断
一个独立 step 的动作效果。

### 5.2 先归一化整体朝向

[`normalizeCubeOrientation()`](../src/bld/bldProgressAnalyzer.ts#L119) 枚举 24 种整体朝向，找到
中心 pieces 回到固定位置的表示。随后所有关键比较都看归一化后的 edge/corner pieces 与
orientation，而不是只过滤文本上的 `x/y/z`。

这是蓝牙链路必须做的处理：整体转体可能以 `M R' L` 等外层 / slice 事件组合出现，动作
文本里不一定有一个显式 `x`。

### 5.3 候选来源一：动作段净效果 `candidate`

[`detectCandidateUnit()`](../src/bld/bldProgressAnalyzer.ts#L144) 先数当前 `segmentDelta` 中发生
变化的 cubie：

- `0 < changedEdges <= 3` 且角不变：可能是棱单元；
- `0 < changedCorners <= 3` 且棱不变：可能是角单元；
- 棱角都有变化且总 changed cubie 为 4：可能是奇偶。

只数块不够，函数还会把玩家动作段取逆，在 solved 上构造 `inverseDelta`，再调用
`encodeBldState()` 验证它能否按当前 buffer / 字母表编码成合法双目标。普通棱或角必须恰好
得到两个目标字母，奇偶必须两边都是非空奇数目标。

这里取逆的原因是：玩家执行的是“消掉某个打乱 code”的算法；encoder 的输入语义则是
“待复原的状态”。把玩家算法的净效果直接编码，会得到反方向的目标关系。

### 5.4 候选来源二：实际状态转换 `transitionCandidate`

[`candidateFromStateTransition()`](../src/bld/bldProgressAnalyzer.ts#L235) 调用
`detectBldTransitionCode(lastTrustedState, normalizedActualState, settings)`。

encoder 内部不是查看推荐顺序，而是针对一个 orbit 枚举“buffer 与第一 target 交换，再与
第二 target 交换”，看哪一对能把 `before` 精确变成 `after`。匹配成功后返回这两个 target
的字母。实现见 [`bldEncoder.ts:240-311`](../src/bld/bldEncoder.ts#L240)。

这条路径是修复历史 Bug 的核心：如果实际转换是 `SW`，它会直接得到 `SW`，即使初始
canonical code 的相同位置写的是 `SG`。

当前 `candidateFromStateTransition()` 只直接构造普通棱 / 角 cycle；奇偶仍主要由动作段净
效果路径识别。

### 5.5 候选来源三：恰好消耗一个实时状态 unit

[`stateCodeUnits()`](../src/bld/bldProgressAnalyzer.ts#L260) 对实际 CubeState 做两步转换：

```text
当前实际 CubeState
  -> normalizeCubeOrientation
  -> encodeBldState
  -> createBldCodeUnitsFromSolveCode
```

[`candidateFromConsumedStateUnit()`](../src/bld/bldProgressAnalyzer.ts#L277) 的条件非常严格：

```text
current.length === previous.length - 1
并且 current[i] === previous[i + 1] 对所有 i 都成立
```

只有新的剩余列表完整等于旧列表去掉第一项后的 suffix，才返回旧列表第一项。它的含义是：
“根据两个实时状态快照，可以证明玩家刚好消耗了一个 unit”。

它和旧 `plannedUnits` 的关键区别是：

- `trustedStateUnits` 每接受一个实际边界就更新；
- 比较对象来自玩家动作前后的实际状态；
- 它没有另一份冻结的初始答案队列；
- 一旦换循环导致剩余 code 全局重排，suffix 条件会失败，控制权交给实际 transition。

### 5.6 候选强度与优先级

主选择逻辑位于 [`bldProgressAnalyzer.ts:350-395`](../src/bld/bldProgressAnalyzer.ts#L350)。可简化为：

```ts
actualCandidate =
  consumedStateCandidate ??
  (transitionCandidateIsStrong ? transitionCandidate : null);

acceptedCandidate =
  actualCandidate ??
  (outcome === "dnf" || stateAdvanced ? directCandidate : null);
```

解释如下：

1. 如果前后实时剩余列表严格证明消耗一项，证据最直接；
2. 否则，实际状态转换必须同时表现出“剩余 unit 数减少”“changed cubie 数减少”，或与动作段
   候选形成足够强的交叉验证，才算 strong；
3. 最后才使用动作段净效果；对 completed，必须向 solved 推进；对 DNF，允许保留出错前的
   合法动作段。

另外，completed 若剩余 unit 数和 changed cubie 数都没有改善，会拒绝候选。这个门槛防止
动作序列中偶然短暂出现一个合法三循环形状，就被错误提交成 step。对应回归测试位于
[`bldProgressAnalyzer.test.ts:696`](../src/bld/bldProgressAnalyzer.test.ts#L696)。

### 5.7 lookahead：把整体转体尾巴并入当前 step

候选首次成立时不立刻截断。代码在
[`bldProgressAnalyzer.ts:406-448`](../src/bld/bldProgressAnalyzer.ts#L406) 向后查看最多 3 个 move；
如果归一化后 cubie 状态不变，就把这些事件一并吞入当前 step。

这是针对蓝牙整体转体会拆成多个外层 / slice 事件的现实输入模型。测试中的
`M R' L` 尾段最终仍属于前一个 cycle，见
[`bldProgressAnalyzer.test.ts:655`](../src/bld/bldProgressAnalyzer.test.ts#L655)。

### 5.8 接受边界

确定 `boundaryCandidate` 后，代码在
[`bldProgressAnalyzer.ts:451-483`](../src/bld/bldProgressAnalyzer.ts#L451)：

1. 创建 `player-N` unit，`source` 固定为 `player`；
2. 创建按时间顺序编号的 `bld-N` step；
3. 保存 `startMoveIndex/endMoveIndex` 与 `startMs/endMs`；
4. 将边界 CubeState、剩余 units、changed cubie 数和朝向修正提升为新的可信基线；
5. 清空 segment，从下一动作重新检测。

这里 step 的 `label` 来自刚创建的 player unit，而 player unit 的 target 来自上面的实际候选，
不来自记录中的推荐 `solveCode`。

---

## 6. 收尾与 DNF 逻辑

### 6.1 只有整体朝向变化的尾段

扫描完成后，若仍有未归属动作，但 `segmentDelta` 归一化后的 changed cubie 数为 0，则它
只是整体朝向尾段。代码会把最后一个 step 的结束边界扩到最后一动作，不制造 error，见
[`bldProgressAnalyzer.ts:490-505`](../src/bld/bldProgressAnalyzer.ts#L490)。

### 6.2 completed 的未识别尾段

completed 局里有无法识别的尾段时，analyzer 不会伪造一个 DNF `bld-error`。它记录
`bld-completed-unrecognized-tail` diagnostic，并让最后阶段覆盖到总时长；若连一个阶段都没有，
则只留下 diagnostic。对应测试见
[`bldProgressAnalyzer.test.ts:726`](../src/bld/bldProgressAnalyzer.test.ts#L726)。

### 6.3 DNF 的错误尾段

DNF 若存在无法识别的尾段，只追加一个 `bld-error`：

- 起点是最后可信边界后的第一动作；
- 终点是最后动作；
- `endMs` 使用整局 `durationMs`，覆盖停止转动到按下 DNF 的时间；
- 错误段不生成假的 player code。

### 6.4 inferred code 必须从最后可信状态生成

DNF 的黄色补全 code 在
[`bldProgressAnalyzer.ts:530-541`](../src/bld/bldProgressAnalyzer.ts#L530) 生成：

```ts
encodeBldState(lastTrustedState, settings)
  -> createBldCodeUnitsFromSolveCode(..., "inferred")
```

不能从 DNF 最终错误状态编码，否则玩家的误操作也会混入“尚未完成的目标”；也不能从最初
推荐 code 做字符串删前缀，因为玩家可能改变循环顺序。

后续 DNF 回归又暴露过一个独立问题：某一过渡版本为了避免错误尾段误识别，直接在 DNF
关闭了 remaining-state inference，导致正确的 `CP` 也丢失。最终策略是：DNF 仍允许用实时
剩余状态确认最后一个边界；但一旦某个边界**只能**靠这个 fallback 才成立，就把它视作最后
可信边界并停止继续扫描，禁止在后续错误动作中做滑动窗口恢复。相关控制是
`usedDnfStateFallback` 与 `forcedUnrecognizedTail`，见
[`bldProgressAnalyzer.ts:398-404`](../src/bld/bldProgressAnalyzer.ts#L398) 和
[`bldProgressAnalyzer.ts:484-487`](../src/bld/bldProgressAnalyzer.ts#L484)。

真实回归 `GZ -> CP -> IM 出错` 期望：

- player：`棱GZ`、`棱CP`；
- `bld-error` 从 move index 28 开始；
- inferred：`棱IM`、`棱FX`、`棱KS`；
- `trustedThroughMoveIndex = 27`。

断言见 [`bldProgressAnalyzer.test.ts:473-528`](../src/bld/bldProgressAnalyzer.test.ts#L473)。

---

## 7. 历史演变：Bug 是怎样一步步形成的

### 7.1 第 0 版：纯动作段净效果

Phase 6 最早草稿的核心其实很直接：

```text
逐动作扩展 segment
  -> detectCandidateUnit(segmentDelta, segmentMoves)
  -> 一旦构成合法单元就立即提交
  -> 清空 segment
```

它没有 `plannedUnits`，标签由 `segmentMoves` 的逆变换编码得到。从设计方向上说，这一版
符合“按玩家实际动作识别”。

但它在真实输入下不够稳：

- 整体转体可能被蓝牙拆成多个动作，并改变中心朝向；
- 非 buffer cycle / 换循环会让当前状态的 canonical code 整体重排；
- 某些完整 cycle 并不让 changed cubie 数严格减少；
- 扫描中间可能短暂出现一个看似合法、但实际上向错误方向移动的三循环形状；
- 只看 segment 自身，难以利用“上一个可信局面到当前局面”的信息。

所以后续开始加入剩余状态重编码、整体朝向归一化和多候选选择。这些增强本身有必要，但
第一次实现把“实时状态证据”与“预设答案队列”混在了一起。

### 7.2 造成问题的早期增强版：冻结一个 `plannedUnits`

历史补丁中出现了以下结构（伪代码按旧实现还原）：

```ts
let remainingUnits = remainingCodeUnits(initialState, settings);
const plannedUnits = [...remainingUnits];
let followingGeneratedOrder = true;

for (const move of moves) {
  const candidate = detectCandidateUnit(...actual segment...);
  const candidateRemainingUnits = remainingCodeUnits(actualState, settings);
  const generatedCodeCandidate = candidateFromConsumedGeneratedUnit(
    remainingUnits,
    candidateRemainingUnits,
  );

  const nextPlannedUnit = plannedUnits[0];
  const plannedProgressCandidate =
    stateAdvanced && sameKind(nextPlannedUnit, progressKind)
      ? candidateFromCodeUnit(nextPlannedUnit)
      : null;

  const acceptedCandidate =
    generatedCodeCandidate ??
    (candidateMatchesPlan ? candidate : plannedProgressCandidate) ??
    candidate;
}
```

这里有两条会把推导 code 注入 step 名称的路径。

#### 路径 A：`generatedCodeCandidate`

如果重新编码后的列表恰好比旧列表少一项，旧函数就直接返回旧列表的第一项。这个标签不是
从该动作段解码出来的，而是“从 canonical 剩余列表中被认为消耗掉的那一项”。它又排在
`acceptedCandidate` 的第一优先级，因此可以覆盖实际动作段候选。

#### 路径 B：`plannedProgressCandidate`

当实际 `candidate` 不在 `plannedUnits` 中时，旧代码没有因此相信玩家实际转换，反而只看：

- changed cubie 是否减少；
- 当前看起来是棱、角还是奇偶；
- `plannedUnits[0]` 的 kind 是否相同。

这三个条件只能证明“玩家大概完成了一个棱 step”，完全不能证明字母就是计划队首。可旧代码
却用 `candidateFromCodeUnit(nextPlannedUnit)` 把队首字母直接填成 step 标签。

### 7.3 为什么 Bug 表现为“总是和推导 code 一致”

用实际 `SW`、推导 `SG` 举例：

```text
初始状态 encodeBldState
  -> plannedUnits 中此处是 SG

玩家实际操作
  -> direct / transition candidate = SW
  -> SW 不在 plannedUnits，candidateMatchesPlan = false

状态又确实更接近 solved
  -> stateAdvanced = true
  -> progressKind = edge
  -> plannedUnits[0] 也是 edge
  -> plannedProgressCandidate = SG

旧 acceptedCandidate 选择链
  -> 选择 SG，而不是 SW
  -> createBldCodeUnit 用 SG 生成标签“棱SG”
```

之后旧代码还会从 `plannedUnits` 删除已接受项，并用 `followingGeneratedOrder` 记录玩家是否
仍按生成顺序。由于第一处偏差已经被回退机制改写成计划项，系统往往继续认为自己仍在跟随
generated order，下一步又重复相同判断。

换句话说，旧实现形成了一个自证循环：

```text
用推导 code 选标签
  -> 选出的标签当然存在于推导计划
  -> 因此判定玩家仍在跟随推导顺序
  -> 下一步继续优先使用推导 code
```

这就是“无论实际执行如何，阶段判断看起来总和推导 code 一致”的直接原因。

### 7.4 中途补丁为何没有真正解决

历史中曾尝试：

- 只有 `generatedCodeCandidate` 也存在于计划时才优先；
- 一旦匹配到计划中非队首项，就把 `followingGeneratedOrder` 设为 false；
- 对最后一个 completed candidate 增加特殊优先级；
- 用朝向是否稳定、剩余数量是否减少来判断 transition 是否 strong。

这些补丁让某些 fixture 通过，却仍在同一个错误模型里调优：`plannedUnits` 依然是标签真值，
只是何时允许覆盖真实候选变得更复杂。失败日志中已经能看到典型证据：实际 direct / transition
是 `SW`，`planned` 是 `SG`，最终 `accepted` 仍是 `SG`。

最终修复没有继续添加例外，而是直接删除整条计划队列：

- 删除 `plannedUnits`；
- 删除 `followingGeneratedOrder`；
- 删除 `plannedProgressCandidate`；
- 将 `candidateFromConsumedGeneratedUnit` 改成语义更准确的
  `candidateFromConsumedStateUnit`；
- `trustedStateUnits` 只保存并更新实际可信状态快照；
- 新增 `detectBldTransitionCode(before, after)`，从实际转换解码标签。

### 7.5 测试为什么一开始没有拦住

初期测试大多采用以下构造：

```text
给定一个 cycle algorithm
  -> 用它的逆构造 initialState
  -> encodeBldState(initialState) 得到 expectedCode
  -> 执行原 algorithm 复原
  -> 断言 detected label === expectedCode
```

对单个 cycle 而言，generated code 与 player code 本来就应该相同。测试即使通过，也只能证明
“正常顺序能识别”，不能证明 analyzer 与 generated order 解耦。部分中间测试甚至直接以
“detects all generated-code stages”命名，并断言检测标签等于推导列表；这会反过来固化错误
行为。

真正有效的回归必须让两个答案故意不同。当前测试明确覆盖：

- slice-turn 序列：推导 7 个标签，实际检测为 5 个不同转换；
- 重排执行：第一步直接从计划中间的 `SJ` 开始，末尾实际为 `QT`；
- 推导 `SG`，实际 `SW`；
- 实际最后两步为 `QS`、`JS`，与初始推导列表不同。

每组都显式断言：

```ts
expect(detectedLabels).not.toEqual(
  generatedUnits.map((unit) => unit.label),
);
```

证据分别位于
[`bldProgressAnalyzer.test.ts:274-325`](../src/bld/bldProgressAnalyzer.test.ts#L274)、
[`327-380`](../src/bld/bldProgressAnalyzer.test.ts#L327)、
[`382-430`](../src/bld/bldProgressAnalyzer.test.ts#L382) 和
[`432-470`](../src/bld/bldProgressAnalyzer.test.ts#L432)。

---

## 8. 当前设计为何不会重演同一个 Bug

当前实现仍然会使用 encoder，但“使用 encoder”与“依赖预生成 code”不是一回事。

| 当前路径 | 输入是否包含玩家已经做出的动作 | 标签证据 |
|---|---:|---|
| `detectCandidateUnit` | 是，输入为当前 segment moves | 动作段实际净效果的逆编码 |
| `detectBldTransitionCode` | 是，输入为前后实际 CubeState | 精确复现 before -> after 的两个 target swap |
| `candidateFromConsumedStateUnit` | 是，比较两个实时状态的编码结果 | 仅在完整 suffix 关系成立时返回被实际消耗的 unit |
| DNF `inferredUnits` | 是，输入为最后可信实际状态 | 只用于黄色补全，不绑定 player step |

当前主循环没有读取 `record.bld.solveCode`，也没有冻结 `initialState` 的副本作为后续标签计划。
当玩家顺序发生变化、换循环导致 code 重排时，suffix 匹配会自然失败，transition 路径仍可返回
玩家实际 target。

需要保留一个语义边界：如果玩家实际执行恰好与 canonical code 相同，检测结果当然也会相同。
“解耦”并不意味着强行制造不同结果，而是结果相同必须来自实际状态证据，而不是来自预设队列。

---

## 9. 当前实现的限制与维护注意点

### 9.1 这是基于状态证据的启发式组合，不是唯一最优切分器

analyzer 从左到右提交第一个可信边界，不做全局回溯，也不枚举所有子区间寻找最大 step 数。
这是为了保证 DNF 后不会绕过错误动作继续捡到偶然合法的 cycle。代价是：如果一个非常特殊的
动作序列在更早位置形成强候选，边界选择仍取决于当前强度规则。

### 9.2 `changedCubies` 只是进度证据，不代表 code 长度

换循环可能在解决一个实际 unit 后不减少 changed cubie 数，甚至让 canonical 剩余 code 重排。
所以当前代码不能只靠 `candidateChangedCubies < trustedChangedCubies`；它还需要 transition 和
state-unit suffix 证据。

### 9.3 整体转体 lookahead 有输入模型假设

当前最多查看后 3 个事件，对应项目现有蓝牙外层 / slice 拆分方式。如果未来输入层可能把一次
整体转体拆成更多事件，这个上限和测试需要一起调整，不能只改 analyzer 常数。

### 9.4 transition 目前不直接识别奇偶

`detectBldTransitionCode()` 只在一个 orbit 改变、另一个 orbit 不变时返回目标，因此普通棱角
cycle 的实际命名最可靠；奇偶仍依靠 `detectCandidateUnit()` 对动作段净效果编码。如果以后出现
奇偶误切分，应优先扩展明确的双 orbit transition 模型，而不是重新引入计划队列。

### 9.5 不要把测试重新写成只验证 generated order

新增真实序列测试时，至少保留一组“generated labels 与 detected labels 明确不同”的断言。
仅仅增加更多按生成顺序复原的样例，覆盖率看似提高，却无法防止这次 Bug 回归。

### 9.6 DNF 必须守住第一条不可信边界

不要为了识别更多绿色 step 恢复滑动窗口，也不要对最终错误状态编码 inferred code。正确不变量
是：

```text
player units 来自最后可信边界之前
bld-error 覆盖第一条不可信边界到 DNF 结束
inferred units 从 lastTrustedState 重新编码
```

---

## 10. 推荐阅读顺序

1. [`bldProgressAnalyzer.ts:299`](../src/bld/bldProgressAnalyzer.ts#L299)：先读主循环，掌握三类
   candidate、优先级和边界提交。
2. [`bldProgressAnalyzer.ts:119`](../src/bld/bldProgressAnalyzer.ts#L119)：理解为什么必须先做整体
   朝向归一化。
3. [`bldEncoder.ts:279`](../src/bld/bldEncoder.ts#L279)：看 actual before/after transition 如何解码
   两个 target，而不是读取推荐 code。
4. [`bldEncoder.ts:325`](../src/bld/bldEncoder.ts#L325)：理解完整状态编码和 transition 编码的用途
   差异。
5. [`bldCodeUnits.ts:59`](../src/bld/bldCodeUnits.ts#L59)：看 target 数组怎样拆成棱、角、奇偶 unit。
6. [`bldProgressAnalyzer.test.ts:274`](../src/bld/bldProgressAnalyzer.test.ts#L274)：重点看 generated 与
   actual 不同的四组回归，而不是只看最简单的单 cycle 测试。
7. [`solveSessionController.ts:647`](../src/session/solveSessionController.ts#L647)：最后回到调用方，确认
   analyzer 接收的是哪份初始状态、动作和 settings，以及记录何时创建。

## 11. 一句话心智模型

> 推荐 code 回答“按 encoder 的 canonical 顺序，这个打乱可以怎样复原”；
> `bldProgressAnalyzer` 应回答“玩家这一次实际上按什么顺序、完成了哪些状态转换”。
> 两者可以相同，但前者永远不能作为后者的答案来源。
