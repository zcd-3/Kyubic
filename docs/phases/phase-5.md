# Phase 5：BLD 基础模式与固定朝向

> v0.1 状态：已完成

## 目标

建立与 CFOP 分离、但共享会话和回放基础设施的 BLD 模式，包括固定朝向、筛选打乱、彳亍
编码、总时间和记录快照。

## 已交付

- BLD 方法入口；
- 彳亍编码、棱 buffer、角 buffer、朝上/朝前颜色设置；
- 24 个合法固定朝向及设备面映射；
- 不筛选、只练角、只练棱三类打乱；
- Worker 有界生成与状态复核；
- 与 scramble/settings 原子绑定的推荐 code；
- `Next`、Reset、设置保存和方法切换的统一重启路径；
- BLD 总时间、DNF、IndexedDB 记录与真实时间回放；
- 本局设置、filter、推荐 code 和朝向快照。

## 固定朝向

固定朝向不是相机偏好，而是 BLD 的逻辑坐标：

```text
物理蓝牙面
  -> 所选朝上/朝前坐标
  -> scramble matcher
  -> CubeState / encoder / record
  -> Replay
```

同一个显示 notation 在键盘、蓝牙、打乱、code、记录和回放中始终指向同一个逻辑面。

## 推荐 code

`bldScrambleWorker` 返回 `{ scramble, filter, code, attemptCount }`，避免打乱和 code 错配。
encoder 支持换循环、外部循环、翻棱/翻角、奇偶和可选 buffer。

Phase 5 最初用单一 `all` step 建立 BLD 回放接口；该临时结构已被 Phase 6 的动态 step
正式替代，v0.1 不保留旧 BLD `all` 兼容分支。

## 主要实现

- [`../../src/orientation/fixedOrientation.ts`](../../src/orientation/fixedOrientation.ts)
- [`../../src/bld/bldScrambleWorker.ts`](../../src/bld/bldScrambleWorker.ts)
- [`../../src/bld/bldEncoder.ts`](../../src/bld/bldEncoder.ts)
- [`../../src/bld/bldTypes.ts`](../../src/bld/bldTypes.ts)
- [`../../src/records/createBldSolveRecord.ts`](../../src/records/createBldSolveRecord.ts)
- [`../../src/solve/BldRecommendedCode.tsx`](../../src/solve/BldRecommendedCode.tsx)

Phase 6 根据玩家实际动作识别 BLD 阶段，不再把推荐 code 当成进度脚本。
