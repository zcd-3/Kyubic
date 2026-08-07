# Phase 2：CFOP 七阶段与蓝牙输入

> v0.1 状态：已完成

## 目标

把基础复原记录升级为可解释的 CFOP 七阶段记录，并让 Moyu WeiLong V10 AI 与键盘共享
同一条会话、分析和回放链。

## 已交付

- Cross、F2L1–F2L4、OLL、PLL 七阶段；
- 白底/黄底候选 frame 与自动判定；
- 初始已完成阶段和同一步跨阶段的 skipped 语义；
- 阶段时间、累计、Inspect、Execute、步数、TPS 和状态；
- Moyu WeiLong V10 AI 连接、身份校验、设备时钟拟合和丢包诊断；
- 双转合并以及蓝牙外层动作推导 `M/S/E`；
- 设备面到当前逻辑面的动态映射；
- 无角度夹断的鼠标相机拖动。

## CFOP 判定

```text
打乱 CubeState
  -> 为候选底色创建 CfopProgressTracker
  -> 每个逻辑动作后检查 Cross / F2L / OLL / PLL
  -> 结束时用 finalized moves 重放
  -> createCfopSteps()
```

CFOP 的阶段依赖顺序固定。F2L 只有在 Cross 后推进，OLL 只有完整 F2L 后成立，PLL 以
逻辑 solved 为最终条件，最后 AUF 计入 PLL。

## 蓝牙动作边界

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

## 主要实现

- [`../../src/cfop/cfopProgressTracker.ts`](../../src/cfop/cfopProgressTracker.ts)
- [`../../src/cfop/cfopStateInspector.ts`](../../src/cfop/cfopStateInspector.ts)
- [`../../src/cfop/createCfopSteps.ts`](../../src/cfop/createCfopSteps.ts)
- [`../../src/input/bluetooth/MoyuAiV10Input.ts`](../../src/input/bluetooth/MoyuAiV10Input.ts)
- [`../../src/input/moveInputCombiner.ts`](../../src/input/moveInputCombiner.ts)
- [`../../src/input/bluetoothFaceMapper.ts`](../../src/input/bluetoothFaceMapper.ts)

Phase 3 将这些记录持久化并支持连续多局。
