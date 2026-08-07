# Phase 1：实时会话与自定义回放

> v0.1 状态：已完成

## 目标

建立 Kyubey 的最小完整闭环：从生成打乱开始，经过输入校验、观察和复原计时，最终生成
记录并在项目内部按真实时间回放。

## 已交付

- React、TypeScript、Vite 与 `cubing.js` 应用骨架；
- `MoveInputEvent` 统一输入契约；
- `CubeStateTracker` 同步维护逻辑魔方状态；
- `CubingPlayerAdapter` 独立维护 3D 动画；
- 随机打乱、手动打乱、token 匹配和偏差抵消；
- 观察时间、第一转 `tMs = 0`、单调动作时间戳和 solved 检测；
- `SolveRecord`、动作列表、播放/暂停、倍速、逐步与时间轴拖动。

## 核心流程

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

## 稳定约束

- 相机拖动不产生魔方动作；
- 打乱 token 完成后仍必须核验最终 CubeState；
- 纠错序列使用标准记号，不产生 `R3` 一类累计记号；
- Reset 清理计时和会话状态，但不销毁长期输入基础设施。

## 主要实现

- [`../../src/session/solveSessionController.ts`](../../src/session/solveSessionController.ts)
- [`../../src/cube/cubeStateTracker.ts`](../../src/cube/cubeStateTracker.ts)
- [`../../src/cube/cubingPlayerAdapter.ts`](../../src/cube/cubingPlayerAdapter.ts)
- [`../../src/scramble/scrambleMatcher.ts`](../../src/scramble/scrambleMatcher.ts)
- [`../../src/scramble/correctionCalculator.ts`](../../src/scramble/correctionCalculator.ts)
- [`../../src/replay/replayController.ts`](../../src/replay/replayController.ts)

Phase 2 在这条会话和回放主干上加入 CFOP 与蓝牙输入。
