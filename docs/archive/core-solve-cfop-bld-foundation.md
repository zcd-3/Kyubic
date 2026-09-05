# 核心会话、CFOP 与 BLD 基础（历史记录）

> 实施状态：已完成。原开发节点为 `0.1.0`。
> 本文由原 `docs/phases/` 下的 Phase 1–6 阶段文档合并而成，仅作为 0.1.0 的历史设计与实现记录；当前运行时细节见 [`../feature-flows.md`](../feature-flows.md)。

Kyubic 0.1.0 已完成项目基本功能。Phase 1–6 不再作为待实施计划，而是说明每一阶段解决了
什么问题、形成了哪些稳定边界，以及最终由哪些模块承接。

## 版本状态

- 版本：`0.1.0`
- 状态：基本功能完成
- 支持模式：CFOP、BLD
- 输入：键盘、调试按钮、Moyu WeiLong V10 AI 蓝牙魔方
- 数据：浏览器 IndexedDB 记录，`localStorage` 设置与偏好
- 回放：真实时间轴、动作/阶段跳转、停顿区间、倍速与拖动

## 阶段总览

| 阶段 | 核心交付 | 对应提交 | 状态 |
|---|---|---|---|
| Phase 1 | 实时会话、逻辑魔方、打乱纠错、计时和自定义回放 | `5c42e11` 基线 | 已完成 |
| Phase 2 | CFOP 七阶段、蓝牙 V10、逻辑动作规范化 | `1925e69` | 已完成 |
| Phase 3 | 连续会话、IndexedDB 历史、App Shell 与复盘子窗口 | `ef78039` | 已完成 |
| Phase 4 | 设置、DNF、Cross/XCross 与 DeepSeek CFOP 分析 | `6eddb05` | 已完成 |
| Phase 5 | BLD 固定朝向、筛选打乱、彳亍编码与记录 | `a786f01` | 已完成 |
| Phase 6 | 基于玩家实际序列的 BLD 动态阶段与 DNF 补全 | `82ae39e` | 已完成 |

## 完整链路

```mermaid
flowchart LR
    INPUT["键盘 / 蓝牙动作"]
    SESSION["SolveSessionController"]
    STATE["CubeStateTracker"]
    ANALYSIS["CFOP / BLD Analyzer"]
    RECORD["SolveRecord / IndexedDB"]
    REPLAY["ReplayController"]

    INPUT --> SESSION --> STATE --> ANALYSIS --> RECORD --> REPLAY
```

0.1.0 的基本功能包括：

1. 随机或手动打乱、逐 token 校验、偏差纠错和最终 CubeState 核验；
2. 观察、复原、DNF、动作时间戳、停顿估算和结果记录；
3. CFOP 七阶段、白/黄底配置、Cross/XCross 和可选 AI 分析；
4. BLD 固定朝向、buffer、筛选打乱、推荐 code 和动态实际阶段；
5. 本地历史、五个组别、Current/Best Ao5/Ao12、删除与清空；
6. CFOP/BLD 共用的真实时间回放、阶段表、动作列表和时间轴。

## 稳定边界

- `CubeStateTracker` 负责同步逻辑状态，`CubingPlayerAdapter` 负责异步动画。
- 蓝牙原始动画动作与规范逻辑动作分开；记录和分析只消费最终逻辑序列。
- CFOP 与 BLD 使用各自的分析器和记录构建器，共享会话、仓库和回放基础设施。
- BLD 推荐 code 只用于辅助，不决定玩家实际阶段的边界、顺序或名称。
- 固定朝向是 BLD 的逻辑坐标，贯穿打乱、蓝牙、编码、记录和回放。
- 设置是事务式草稿；只有实际修改并保存成功后才重置会话。

## 0.1.0 范围外

以下能力不属于 0.1.0 基本功能完成标准：

- Roux 阶段检测；
- BLD AI 实际请求与结果保存；
- 多盲、四盲、五盲；
- 账号、云同步和跨设备历史；
- Moyu WeiLong V10 AI 以外的蓝牙协议。

## Phase 1：实时会话与自定义回放

> 0.1.0 状态：已完成

### 目标

建立 Kyubic 的最小完整闭环：从生成打乱开始，经过输入校验、观察和复原计时，最终生成
记录并在项目内部按真实时间回放。

### 已交付

- React、TypeScript、Vite 与 `cubing.js` 应用骨架；
- `MoveInputEvent` 统一输入契约；
- `CubeStateTracker` 同步维护逻辑魔方状态；
- `CubingPlayerAdapter` 独立维护 3D 动画；
- 随机打乱、手动打乱、token 匹配和偏差抵消；
- 观察时间、第一转 `tMs = 0`、单调动作时间戳和 solved 检测；
- `SolveRecord`、动作列表、播放/暂停、倍速、逐步与时间轴拖动。

### 核心流程

```text
ScrambleGenerator
  -> SolveSessionController
  -> CubeStateTracker + CubingPlayerAdapter
  -> TimedMove[]
  -> SolveRecord
  -> ReplayController
```

逻辑状态先同步更新，动画随后异步播放，因此结束判定不依赖画面是否已经追平。回放使用记录
中的原始 `tMs` 建立真实时间与 cubing.js 动画时间的映射。

### 稳定约束

- 相机拖动不产生魔方动作；
- 打乱 token 完成后仍必须核验最终 CubeState；
- 纠错序列使用标准记号，不产生 `R3` 一类累计记号；
- Reset 清理计时和会话状态，但不销毁长期输入基础设施。

### 主要实现

- [`../../src/session/solveSessionController.ts`](../../src/session/solveSessionController.ts)
- [`../../src/cube/cubeStateTracker.ts`](../../src/cube/cubeStateTracker.ts)
- [`../../src/cube/cubingPlayerAdapter.ts`](../../src/cube/cubingPlayerAdapter.ts)
- [`../../src/scramble/scrambleMatcher.ts`](../../src/scramble/scrambleMatcher.ts)
- [`../../src/scramble/correctionCalculator.ts`](../../src/scramble/correctionCalculator.ts)
- [`../../src/replay/replayController.ts`](../../src/replay/replayController.ts)

Phase 2 在这条会话和回放主干上加入 CFOP 与蓝牙输入。

## Phase 2：CFOP 七阶段与蓝牙输入

> 0.1.0 状态：已完成

### 目标

把基础复原记录升级为可解释的 CFOP 七阶段记录，并让 Moyu WeiLong V10 AI 与键盘共享
同一条会话、分析和回放链。

### 已交付

- Cross、F2L1–F2L4、OLL、PLL 七阶段；
- 白底/黄底候选 frame 与自动判定；
- 初始已完成阶段和同一步跨阶段的 skipped 语义；
- 阶段时间、累计、Inspect、Execute、步数、TPS 和状态；
- Moyu WeiLong V10 AI 连接、身份校验、设备时钟拟合和丢包诊断；
- 双转合并以及蓝牙外层动作推导 `M/S/E`；
- 设备面到当前逻辑面的动态映射；
- 无角度夹断的鼠标相机拖动。

### CFOP 判定

```text
打乱 CubeState
  -> 为候选底色创建 CfopProgressTracker
  -> 每个逻辑动作后检查 Cross / F2L / OLL / PLL
  -> 结束时用 finalized moves 重放
  -> createCfopSteps()
```

CFOP 的阶段依赖顺序固定。F2L 只有在 Cross 后推进，OLL 只有完整 F2L 后成立，PLL 以
逻辑 solved 为最终条件，最后 AUF 计入 PLL。

### 蓝牙动作边界

```text
设备通知
  -> 解密与包序校验
  -> 设备时钟拟合
  -> 固定/动态面映射
  -> Slice 与双转合并
  -> canonical MoveInputEvent
```

设备原始外层动作可用于实时动画；组合后的逻辑动作只进入 CubeState、CFOP、记录和回放，
避免同一转动被应用两次。

### 主要实现

- [`../../src/cfop/cfopProgressTracker.ts`](../../src/cfop/cfopProgressTracker.ts)
- [`../../src/cfop/cfopStateInspector.ts`](../../src/cfop/cfopStateInspector.ts)
- [`../../src/cfop/createCfopSteps.ts`](../../src/cfop/createCfopSteps.ts)
- [`../../src/input/bluetooth/MoyuAiV10Input.ts`](../../src/input/bluetooth/MoyuAiV10Input.ts)
- [`../../src/input/moveInputCombiner.ts`](../../src/input/moveInputCombiner.ts)
- [`../../src/input/bluetoothFaceMapper.ts`](../../src/input/bluetoothFaceMapper.ts)

Phase 3 将这些记录持久化并支持连续多局。

## Phase 3：连续会话、本地历史与应用外壳

> 0.1.0 状态：已完成

### 目标

把单局演示改造成可连续使用的本地应用：每局完成后立即准备下一局，同时在同一 App Shell
中保存、查看和删除历史记录。

### 已交付

- 会话状态收敛为 `ready | correcting | inspection | solving`；
- 打乱加载状态独立为 `generating | ready | error`；
- solved/DNF 后保存记录、重置 runtime 并生成下一条打乱；
- IndexedDB `LocalSolveRepository`；
- 常驻历史侧栏和非模态 Replay 子窗口；
- 完成后自动打开新记录，进入 inspection 时关闭旧复盘；
- 历史删除、分组清空和保存失败重试；
- Notion/Absolutely 风格的统一界面。

### 数据所有权

```text
LocalSolveRepository -> App.records -> HistorySidebar
                                  -> ReplayPage(selectedRecord)
SolveSessionController ----------> 下一局仍在底层运行
```

`App` 是历史数组、当前复盘记录和保存错误的 React 所有者。Controller 只生成记录并通过
回调报告结果，不直接管理历史 UI。

### 0.1.0 后续整合

Phase 5/6 在相同历史基础上增加：

- 1–5 组别及当前组别持久化；
- 记住复原方法和键盘/蓝牙输入；
- Current Ao5/Ao12 与所有连续窗口中的 Best；
- CFOP/BLD 混合记录的 method-aware 成绩显示。

### 主要实现

- [`../../src/app/App.tsx`](../../src/app/App.tsx)
- [`../../src/records/LocalSolveRepository.ts`](../../src/records/LocalSolveRepository.ts)
- [`../../src/history/HistorySidebar.tsx`](../../src/history/HistorySidebar.tsx)
- [`../../src/history/HistoryGroupRepository.ts`](../../src/history/HistoryGroupRepository.ts)
- [`../../src/history/historyAverages.ts`](../../src/history/historyAverages.ts)
- [`../../src/replay/ReplayPage.tsx`](../../src/replay/ReplayPage.tsx)

Phase 4 在这个应用外壳中加入设置、DNF 和 CFOP 局后分析。

## Phase 4：设置、DNF 与 CFOP 局后分析

> 0.1.0 状态：已完成

### 目标

提供可持久化设置和完整的 CFOP 局后分析，同时保持玩家真实回放与求解器候选演示相互
独立。

### 已交付

- 应用内设置窗口与版本化 `localStorage` schema；
- CFOP 白底/黄底 checkbox，至少保留一种底色；
- inspection/solving 阶段 DNF；
- DNF 七阶段的 completed、incomplete、not-reached 语义；
- Cross/XCross Worker 求解和候选验证；
- 候选解独立 3D 演示与关键块 stickering；
- DeepSeek 本地 Vite 代理、比较提示词和结果持久化；
- 历史记录中已有 AI 结果的直接回显。

### 设置事务

设置窗口编辑草稿并暂停输入：

- 打开设置不重置当前局；
- 没有修改时 Save 禁用；
- Cancel 保留当前打乱；
- 只有修改并保存成功后，App 才更新设置、关闭复盘并 Reset。

### 分析输入边界

Cross/XCross 只读取：

```text
record.scramble + 候选底色 + analysis kind
```

它不读取玩家动作、阶段、用时或 DNF 结果。DeepSeek 比较才读取玩家实际序列、阶段与候选
方案。求解器演示使用独立 player，不改变真实回放 controller。

### 主要实现

- [`../../src/settings/appSettings.ts`](../../src/settings/appSettings.ts)
- [`../../src/settings/SettingsDialog.tsx`](../../src/settings/SettingsDialog.tsx)
- [`../../src/analysis/cubeSolverWorker.ts`](../../src/analysis/cubeSolverWorker.ts)
- [`../../src/replay/ReplayAnalysisPanel.tsx`](../../src/replay/ReplayAnalysisPanel.tsx)
- [`../../src/replay/analysisStickering.ts`](../../src/replay/analysisStickering.ts)
- `server/deepseekProxy.ts`（已在 0.1.1 删除）

Phase 5 复用设置、DNF、仓库和回放基础设施，开放 BLD 模式。

## Phase 5：BLD 基础模式与固定朝向

> 0.1.0 状态：已完成

### 目标

建立与 CFOP 分离、但共享会话和回放基础设施的 BLD 模式，包括固定朝向、筛选打乱、彳亍
编码、总时间和记录快照。

### 已交付

- BLD 方法入口；
- 彳亍编码、棱 buffer、角 buffer、朝上/朝前颜色设置；
- 24 个合法固定朝向及设备面映射；
- 不筛选、只练角、只练棱三类打乱；
- Worker 有界生成与状态复核；
- 与 scramble/settings 原子绑定的推荐 code；
- `Next`、Reset、设置保存和方法切换的统一重启路径；
- BLD 总时间、DNF、IndexedDB 记录与真实时间回放；
- 本局设置、filter、推荐 code 和朝向快照。

### 固定朝向

固定朝向不是相机偏好，而是 BLD 的逻辑坐标：

```text
物理蓝牙面
  -> 所选朝上/朝前坐标
  -> scramble matcher
  -> CubeState / encoder / record
  -> Replay
```

同一个显示 notation 在键盘、蓝牙、打乱、code、记录和回放中始终指向同一个逻辑面。

### 推荐 code

`bldScrambleWorker` 返回 `{ scramble, filter, code, attemptCount }`，避免打乱和 code 错配。
encoder 支持换循环、外部循环、翻棱/翻角、奇偶和可选 buffer。

Phase 5 最初用单一 `all` step 建立 BLD 回放接口；该临时结构已被 Phase 6 的动态 step
正式替代，0.1.0 不保留旧 BLD `all` 兼容分支。

### 主要实现

- [`../../src/orientation/fixedOrientation.ts`](../../src/orientation/fixedOrientation.ts)
- [`../../src/bld/bldScrambleWorker.ts`](../../src/bld/bldScrambleWorker.ts)
- [`../../src/bld/bldEncoder.ts`](../../src/bld/bldEncoder.ts)
- [`../../src/bld/bldTypes.ts`](../../src/bld/bldTypes.ts)
- [`../../src/records/createBldSolveRecord.ts`](../../src/records/createBldSolveRecord.ts)
- [`../../src/solve/BldRecommendedCode.tsx`](../../src/solve/BldRecommendedCode.tsx)

Phase 6 根据玩家实际动作识别 BLD 阶段，不再把推荐 code 当成进度脚本。

## Phase 6：BLD 动态阶段与玩家实际 code

> 0.1.0 状态：已完成

### 目标

在本局结束时，根据玩家最终记录的规范动作和 CubeState 转换识别动态 BLD step。推荐 code
只用于辅助，不参与实际阶段的边界、顺序或名称。

### 已交付

- 棱三循环、角三循环、翻棱/翻角和奇偶阶段；
- 动态 `bld-1`、`bld-2` 等稳定 ID；
- 实际标签 `棱XX`、`角XX`、`奇偶`；
- 整体朝向归一化和旋转尾段合并；
- DNF 的单一 `bld-error` 尾段；
- 从最后可信状态生成黄色 inferred code；
- 与 CFOP 共用的阶段表、时间轴和跳转；
- BLD AI 禁用占位与只读序列接口。

### 判定流程

```text
bldInitialState + finalized solveMoves
  -> 逐动作重放 actualState
  -> 归一化 24 种整体朝向
  -> 比较 lastTrustedState 与当前 CubeState
  -> 证明一个实际棱/角转换或奇偶
  -> 提交 player step 并移动可信边界
  -> DNF 时从最后可信状态补全 inferred code
```

判定同时使用实际两状态差分、当前状态重新编码的剩余单元和未复原 cubie 数。completed
记录必须向 solved 推进，不能把偶然出现的三循环形状当成阶段。

### DNF 规则

- 已确认阶段保持绿色 `source: player`；
- 最后可信边界后的无法识别动作合并为一个“错误”阶段；
- 不通过滑动窗口绕过错误动作继续寻找绿色阶段；
- 剩余 code 从 `lastTrustedState` 重新编码为黄色 `source: inferred`；
- 观察阶段直接 DNF 不制造空错误阶段。

### 计时与回放

BLD 与 CFOP 使用相同表格列。BLD `Inspect` 是阶段内部估算停顿，不含正式观察时间；
`Execute = duration - Inspect`。阶段标签允许重复，定位依赖稳定 step ID。

### 主要实现与验证

- [`../../src/bld/bldProgressAnalyzer.ts`](../../src/bld/bldProgressAnalyzer.ts)
- [`../../src/bld/bldProgressTypes.ts`](../../src/bld/bldProgressTypes.ts)
- [`../../src/bld/bldCodeUnits.ts`](../../src/bld/bldCodeUnits.ts)
- [`../../src/bld/bldEncoder.ts`](../../src/bld/bldEncoder.ts)
- [`../../src/replay/BldReplayCode.tsx`](../../src/replay/BldReplayCode.tsx)
- [`../../src/bld/bldProgressAnalyzer.test.ts`](../../src/bld/bldProgressAnalyzer.test.ts)

回归用例明确覆盖推荐 `SG`、实际 `SW`，重排执行顺序、实际 `QS/JS`、整体转体、奇偶和
DNF 最后可信状态，证明实际阶段不依赖生成顺序。

Phase 6 完成后，Kyubic 0.1.0 的 CFOP、BLD、记录与回放基本功能闭环完成。
