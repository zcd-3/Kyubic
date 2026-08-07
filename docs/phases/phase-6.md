# Phase 6：BLD 动态阶段与玩家实际 code

> v0.1 状态：已完成

## 目标

在本局结束时，根据玩家最终记录的规范动作和 CubeState 转换识别动态 BLD step。推荐 code
只用于辅助，不参与实际阶段的边界、顺序或名称。

## 已交付

- 棱三循环、角三循环、翻棱/翻角和奇偶阶段；
- 动态 `bld-1`、`bld-2` 等稳定 ID；
- 实际标签 `棱XX`、`角XX`、`奇偶`；
- 整体朝向归一化和旋转尾段合并；
- DNF 的单一 `bld-error` 尾段；
- 从最后可信状态生成黄色 inferred code；
- 与 CFOP 共用的阶段表、时间轴和跳转；
- BLD AI 禁用占位与只读序列接口。

## 判定流程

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

## DNF 规则

- 已确认阶段保持绿色 `source: player`；
- 最后可信边界后的无法识别动作合并为一个“错误”阶段；
- 不通过滑动窗口绕过错误动作继续寻找绿色阶段；
- 剩余 code 从 `lastTrustedState` 重新编码为黄色 `source: inferred`；
- 观察阶段直接 DNF 不制造空错误阶段。

## 计时与回放

BLD 与 CFOP 使用相同表格列。BLD `Inspect` 是阶段内部估算停顿，不含正式观察时间；
`Execute = duration - Inspect`。阶段标签允许重复，定位依赖稳定 step ID。

## 主要实现与验证

- [`../../src/bld/bldProgressAnalyzer.ts`](../../src/bld/bldProgressAnalyzer.ts)
- [`../../src/bld/bldProgressTypes.ts`](../../src/bld/bldProgressTypes.ts)
- [`../../src/bld/bldCodeUnits.ts`](../../src/bld/bldCodeUnits.ts)
- [`../../src/bld/bldEncoder.ts`](../../src/bld/bldEncoder.ts)
- [`../../src/replay/BldReplayCode.tsx`](../../src/replay/BldReplayCode.tsx)
- [`../../src/bld/bldProgressAnalyzer.test.ts`](../../src/bld/bldProgressAnalyzer.test.ts)

回归用例明确覆盖推荐 `SG`、实际 `SW`，重排执行顺序、实际 `QS/JS`、整体转体、奇偶和
DNF 最后可信状态，证明实际阶段不依赖生成顺序。

Phase 6 完成后，Kyubey v0.1 的 CFOP、BLD、记录与回放基本功能闭环完成。
