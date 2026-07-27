# 第二阶段：CFOP 七段检测与分阶段复盘实现计划

## 1. 阶段目标

第二阶段在第一阶段已经完成的实时复原、逻辑 `cubeState`、逐步时间戳和
真实时间回放基础上，实现 CFOP 阶段分析。

本阶段必须完成：

1. 每次复原输入后，使用逻辑 `cubeState` 判断 CFOP 进度。
2. 检测 Cross、F2L、OLL、PLL 四个 CFOP 大阶段。
3. 将 F2L 的四个 pair 分开计算。
4. 每次记录固定生成七个有序阶段：

```text
Cross
F2L 1
F2L 2
F2L 3
F2L 4
OLL
PLL
```

5. 复盘页面显示每个阶段的用时、动作范围和完成状态。
6. 点击阶段后暂停播放，并将全局时间轴跳到该阶段开始位置。
7. 当前阶段、已完成阶段和跳过阶段的交互效果与 playground 一致。

第二阶段不从外部分析 API 获取阶段结果，阶段边界完全由本项目维护的
`cubeState` 和本次 `TimedMove[]` 计算。

---

## 2. 第一阶段基线

第二阶段直接复用第一阶段已有能力：

- `CubeStateTracker` 在每次输入时同步应用动作。
- 逻辑状态和 cubing.js 视觉动画相互独立。
- 第一转严格记录为 `tMs = 0`。
- 后续动作记录单调递增的真实接收时间。
- 记录保存观察时长、复原总时长和估算停顿。
- 回放使用完整 `solutionAlg` 与全局 `TimedMove[]`。
- 回放支持播放、暂停、倍速、前后步和双向拖动。
- 回放能够可靠 seek 到任意真实时间。

本阶段不得重新实现一套独立播放器，也不得通过拼接七段动作字符串生成回放。

---

## 3. 七段定义

```ts
export type CfopStepId =
  | "cross"
  | "f2l-1"
  | "f2l-2"
  | "f2l-3"
  | "f2l-4"
  | "oll"
  | "pll";
```

固定显示顺序：

```ts
export const CFOP_STEP_ORDER: CfopStepId[] = [
  "cross",
  "f2l-1",
  "f2l-2",
  "f2l-3",
  "f2l-4",
  "oll",
  "pll",
];
```

阶段含义：

| 阶段 | 完成条件 |
|---|---|
| Cross | 目标 cross face 的四条棱块全部处于正确位置和方向 |
| F2L 1 | Cross 保持完成，同时至少一个 F2L slot 完成 |
| F2L 2 | Cross 保持完成，同时至少两个 F2L slot 完成 |
| F2L 3 | Cross 保持完成，同时至少三个 F2L slot 完成 |
| F2L 4 | Cross 保持完成，同时四个 F2L slot 全部完成 |
| OLL | F2L 全部完成，最后一层所有贴纸方向统一 |
| PLL | 整个魔方复原；最后的 AUF 计入 PLL |

F2L 1 至 F2L 4 表示 pair 的实际完成顺序，不固定对应 FR、FL、BL、BR。
阶段记录可以额外保存本次里程碑新完成的 slot，供调试或未来 UI 使用。

---

## 4. CFOP 参考坐标系

### 4.1 不依赖摄像机方向

CFOP 检测只读取逻辑 `KPattern`，不能读取 TwistyPlayer 的相机角度。
用户拖动镜头不会改变 CFOP 进度。

### 4.2 Cross face

实现时建立 `CfopFrame`，描述：

- cross 所在面；
- last layer 所在面；
- 四条 cross edge；
- 四个 F2L corner-edge slot；
- last layer 的 edge 和 corner。

```ts
export interface CfopFrame {
  crossFace: CubeFace;
  lastLayerFace: CubeFace;
  crossEdges: readonly PieceTarget[];
  f2lSlots: readonly F2LSlotDefinition[];
  lastLayerPieces: readonly PieceTarget[];
}
```

第一版至少支持项目默认颜色方案对应的 canonical frame。
检测代码不得把 `patternData` 数组下标散落在 React 组件中；所有 piece、
position 和 orientation 映射集中在：

```text
src/cfop/cfopFrame.ts
```

如果第二阶段实现时决定支持任意 cross color，则预定义六个 frame，并在 Cross
首次完成时锁定一个 frame。多个候选同时成立时，按以下顺序消歧：

1. F2L 已完成 slot 数更多者优先。
2. 项目默认 cross color 优先。
3. 使用固定 face 顺序保证结果可复现。

frame 一旦锁定，本次复原中不再切换。

---

## 5. cubeState 判定适配层

新增：

```text
src/cfop/cfopStateInspector.ts
```

接口：

```ts
export interface CfopStateSnapshot {
  crossComplete: boolean;
  solvedF2LSlots: readonly F2LSlotId[];
  ollComplete: boolean;
  solved: boolean;
}

export interface CfopStateInspector {
  inspect(
    cubeState: CubeState,
    frame: CfopFrame,
  ): CfopStateSnapshot;
}
```

判定必须基于 piece 的：

- 当前 position；
- permutation；
- orientation；
- 与目标中心的相对关系。

不能仅通过某一面的颜色数量判断，因为颜色数量无法保证块的位置正确。

### 5.1 Cross

Cross 完成必须同时满足：

- 四条 cross edge 都在目标 position；
- 四条 edge orientation 正确；
- 对应侧面颜色与中心一致。

### 5.2 F2L slot

每个 slot 包含：

```ts
export interface F2LSlotDefinition {
  id: F2LSlotId;
  corner: PieceTarget;
  edge: PieceTarget;
}
```

一个 slot 完成必须同时满足：

- corner 在目标 position 且 orientation 正确；
- edge 在目标 position 且 orientation 正确；
- Cross 当前仍然完成。

返回的是当前同时处于完成状态的 slot 集合，不能累计“历史上曾经完成过”的 slot。

### 5.3 OLL

OLL 完成必须满足：

- 四个 F2L slot 全部完成；
- 最后一层所有 corner 和 edge 的朝向正确；
- 不要求最后一层 permutation 正确。

### 5.4 PLL

PLL 完成直接复用：

```ts
cubeStateTracker.isSolved()
```

PLL 包含最后 AUF，因此不能在“所有块已分组但顶层还差 U/U'/U2”时提前结束。

---

## 6. 实时进度跟踪器

新增：

```text
src/cfop/cfopProgressTracker.ts
```

接口：

```ts
export interface CfopMilestone {
  stepId: CfopStepId;
  completedAtMoveIndex: number;
  completedAtMs: number;
  solvedSlotIds: readonly F2LSlotId[];
}

export interface CfopProgressTracker {
  reset(frame?: CfopFrame): void;

  update(
    cubeState: CubeState,
    move: TimedMove,
  ): readonly CfopMilestone[];

  getMilestones(): readonly CfopMilestone[];
}
```

每次复原动作的处理顺序：

```text
收到 MoveInputEvent
    ↓
应用动作到 CubeStateTracker
    ↓
生成 TimedMove
    ↓
CfopStateInspector.inspect()
    ↓
CfopProgressTracker.update()
    ↓
判断是否 solved
```

进度只允许向前：

```text
Cross → F2L 1 → F2L 2 → F2L 3 → F2L 4 → OLL → PLL
```

如果某一步同时完成多个里程碑，例如 Cross 完成时已经有一个 F2L pair，则同一个
move 可以生成多个 milestone。这些阶段拥有相同的 `completedAtMs`，其中零长度
阶段在记录中标记为 `skipped`。

如果已经完成的 pair 后续被破坏：

- `CfopStateSnapshot` 必须反映当前真实 slot 数；
- 已生成 milestone 不回退；
- 下一个 F2L milestone 仍要求当前同时完成的 slot 数达到新的阈值；
- 不能因为先后完成过两个不同 slot、但从未同时完成两个 slot，就误判 F2L 2。

---

## 7. 会话状态扩展

`SolveSession` 增加：

```ts
export interface SolveSession {
  // 第一阶段已有字段

  cfopFrame: CfopFrame | null;
  cfopMilestones: CfopMilestone[];
}
```

Reset 必须同时：

- 清空所有 milestone；
- 清除锁定的 frame；
- 重置 inspector/tracker；
- 不保留上一局的 F2L slot 顺序。

打乱阶段和纠错阶段只维护普通 `cubeState`，不生成 CFOP milestone。
第一转发生后才开始记录 CFOP 七段进度。

---

## 8. SolveStep 数据结构

扩展第一阶段的 `SolveStep`：

```ts
export interface SolveStep {
  id: CfopStepId;
  label: string;

  startMoveIndex: number;
  endMoveIndex: number;

  startMs: number;
  endMs: number;
  durationMs: number;

  moveCount: number;
  skipped: boolean;

  slotId?: F2LSlotId;
}
```

第二阶段的 CFOP 记录始终有且只有七个 step。

标签：

```ts
export const CFOP_STEP_LABELS = {
  cross: "Cross",
  "f2l-1": "F2L 1",
  "f2l-2": "F2L 2",
  "f2l-3": "F2L 3",
  "f2l-4": "F2L 4",
  oll: "OLL",
  pll: "PLL",
} satisfies Record<CfopStepId, string>;
```

---

## 9. 阶段时间边界

七段必须共享同一条全局真实时间轴。

Cross：

```ts
startMs = 0;
endMs = crossMilestone.completedAtMs;
```

后续阶段：

```ts
startMs = previousStep.endMs;
endMs = currentMilestone.completedAtMs;
durationMs = endMs - startMs;
```

PLL：

```ts
endMs = solveRecord.durationMs;
```

动作范围：

```ts
startMoveIndex =
  stepIndex === 0
    ? 0
    : previousStep.endMoveIndex + 1;

endMoveIndex = milestone.completedAtMoveIndex;
```

边界约定：

- `startMs` 表示该阶段开始前的 cubeState。
- `endMs` 表示完成该阶段的动作时间。
- 时间范围使用半开区间 `[startMs, endMs)` 判定 active step。
- PLL 在最终时刻显示为 completed。
- 阶段用时自然包含该阶段中的无转动间隔和估算停顿。
- 不使用动画结束时间计算阶段用时。

如果：

```ts
startMs === endMs
```

则：

```ts
skipped = true;
moveCount = 0;
```

阶段按钮仍显示，但按照 playground 行为禁用，不作为 active step。

---

## 10. 从 milestone 生成七段记录

新增：

```text
src/cfop/createCfopSteps.ts
```

```ts
export function createCfopSteps(
  moves: TimedMove[],
  milestones: readonly CfopMilestone[],
  durationMs: number,
): SolveStep[];
```

要求：

1. 输出长度严格为 7。
2. 顺序严格符合 `CFOP_STEP_ORDER`。
3. `startMs`、`endMs` 单调不下降。
4. `endMoveIndex` 单调不下降。
5. 最后一个 step 的 `endMs === durationMs`。
6. 所有非 skipped step 的动作范围不重叠、不丢失。
7. 七段拼合覆盖完整复原时间，但不用于重新生成 `solutionAlg`。

如果复原已经 solved，但缺少必要 milestone：

- 不静默伪造正常阶段；
- 记录 detector diagnostic；
- UI 回退为第一阶段的“完整复原”单段展示；
- 开发环境给出明确错误，便于补充测试样例。

---

## 11. 复原记录扩展

`SolveRecord` 增加分析版本：

```ts
export interface SolveRecord {
  // 第一阶段已有字段

  analysisVersion: 2;
  steps: SolveStep[];
  cfopFrameId: string;
}
```

保留：

- 完整 `moves`；
- 完整 `solutionAlg`；
- `inspectionMs`；
- `durationMs`；
- `pauses`；
- 输入来源、设备时间和 sequence。

阶段只是完整记录的索引和统计结果，不是新的动作数据源。

---

## 12. 复盘页面

新增：

```text
src/replay/ReplayStepList.tsx
```

在当前回放控制区显示七个阶段按钮或卡片：

```text
Cross   1.82s
F2L 1   2.41s
F2L 2   3.06s
F2L 3   2.77s
F2L 4   3.42s
OLL     1.13s
PLL     1.86s
```

每项至少显示：

- 阶段名称；
- 阶段用时；
- 动作数；
- active / completed / skipped 状态。

### 12.1 点击跳转

点击普通阶段：

```ts
controller.pause();
controller.seekToTime(step.startMs);
```

结果：

- 回放立即暂停；
- 时间轴跳到阶段开始时间；
- 3D 魔方处于该阶段开始前的状态；
- 动作字符串高亮同步；
- 当前阶段按钮高亮同步；
- 再次点击播放时从该阶段开始继续。

不能调用 cubing.js 的独立内部播放时间作为跳转参数，必须继续使用项目自定义的
真实时间 `seekToTime()`。

### 12.2 当前阶段判定

```ts
export function findActiveStep(
  steps: SolveStep[],
  currentTimeMs: number,
): number;
```

规则：

- 普通阶段在 `[startMs, endMs)` 内 active。
- `currentTimeMs >= endMs` 时显示 completed。
- skipped 阶段不 active。
- 停顿区间仍属于其所在 CFOP 阶段。
- 播放到结尾时七段全部显示 completed。

### 12.3 与 playground 保持一致的交互

复用 playground 已验证的行为：

- 阶段按钮随时间轴实时高亮；
- 点击阶段跳到阶段开始前；
- 跳过阶段显示但禁用；
- 阶段跳转不重新创建 TwistyPlayer；
- 阶段跳转后时间轴、魔方和动作序列保持同一状态；
- 向前或向后拖动时间轴时 active step 都能正确变化。

正式项目继续使用当前独立 UI，不复制 playground 的视觉样式。

---

## 13. ReplayController 扩展

`ReplayState` 增加：

```ts
export interface ReplayState {
  // 第一阶段已有字段
  currentStepIndex: number;
}
```

`ReplayController` 增加：

```ts
seekToStep(stepId: CfopStepId): void;
```

内部仍统一调用：

```ts
seekToTime(step.startMs);
```

所有以下操作后都重新计算 `currentStepIndex`：

- RAF 播放；
- 点击时间轴；
- 鼠标拖动时间轴；
- 上一步；
- 下一步；
- 点击动作；
- 点击阶段；
- 从结尾重新播放。

---

## 14. 文件结构

```text
src/
├─ cfop/
│  ├─ cfopTypes.ts
│  ├─ cfopFrame.ts
│  ├─ cfopStateInspector.ts
│  ├─ cfopProgressTracker.ts
│  ├─ createCfopSteps.ts
│  └─ stepUtils.ts
│
├─ session/
│  └─ solveSessionController.ts
│
├─ records/
│  └─ createSolveRecord.ts
│
├─ replay/
│  ├─ replayController.ts
│  ├─ ReplayStepList.tsx
│  ├─ ReplayTimeline.tsx
│  └─ ReplayPage.tsx
│
└─ types/
   ├─ records.ts
   └─ session.ts
```

---

## 15. 测试计划

### 15.1 cubeState predicate

至少覆盖：

1. solved 状态满足 Cross、F2L 4、OLL、PLL。
2. 只有 Cross 完成。
3. Cross 缺一条 edge。
4. Cross edge 位置正确但 orientation 错误。
5. 单个 F2L slot 完成。
6. 四个 slot 分别完成。
7. F2L 全部完成但 OLL 未完成。
8. OLL 完成但 PLL 未完成。
9. PLL 只差 AUF 时不能提前 solved。

### 15.2 progress tracker

至少覆盖：

1. 正常七段依次完成。
2. 一个动作同时完成两个阶段。
3. F2L pair 完成后被破坏。
4. 两个不同 pair 曾分别完成，但从未同时完成两个，不得误判 F2L 2。
5. 多个 pair 同一步完成。
6. milestone 时间和 move index 单调。
7. Reset 后不继承上一局进度。

### 15.3 step 生成

至少覆盖：

1. 七段长度和标签固定。
2. 时间范围连续。
3. move range 不重叠。
4. skipped step 为零时长。
5. PLL 包含 AUF。
6. 最终 endMs 等于复原总时长。
7. 检测失败时安全回退。

### 15.4 回放交互

至少覆盖：

1. 点击 Cross 跳到 0。
2. 点击 F2L 2 跳到 F2L 2 的 `startMs`。
3. 点击阶段后播放状态变为 paused。
4. skipped 阶段不可点击。
5. 正向播放时 active step 更新。
6. 反向拖动时 active step 回退。
7. 点击动作后阶段高亮同步。
8. 阶段边界处不吞动作。
9. 第一转 `tMs = 0` 时 Cross 回放仍显示第一步动画。
10. 阶段内停顿仍保留真实时间。

---

## 16. 实现顺序

### 16.1 数据与 frame

- 定义七段 ID、label 和记录类型。
- 建立 canonical `CfopFrame`。
- 为 KPattern piece/position/orientation 映射写校准测试。

### 16.2 状态 predicate

- 实现 Cross。
- 实现四个 F2L slot。
- 实现 OLL。
- 复用 solved 检测实现 PLL。

完成后先运行 predicate 测试。

### 16.3 进度 tracker

- 在每步之后读取快照。
- 生成单调 milestone。
- 处理同一步多阶段与 pair 被破坏。
- 接入 Reset。

### 16.4 七段记录

- 从 milestone 生成固定七段。
- 扩展 `SolveRecord`。
- 保留第一阶段完整动作和计时字段。

### 16.5 复盘 UI

- 显示阶段名称、时间和动作数。
- 实现 active/completed/skipped。
- 实现阶段点击跳转。
- 与现有动作序列、停顿标记和时间轴联动。

### 16.6 验收

- 运行单元测试。
- 运行生产构建。
- 用至少三种已知 CFOP 解法人工验收。
- 验证正常解、OLL skip、PLL skip。
- 验证时间轴正向和反向拖动。

---

## 17. 验收标准

第二阶段完成必须同时满足：

1. 一次正常 CFOP 复原固定生成七段。
2. Cross 只在四条 edge 位置和方向都正确时完成。
3. F2L 按当前同时完成的 pair 数推进。
4. F2L 1 至 F2L 4 独立计时。
5. OLL 不依赖 PLL permutation。
6. PLL 以逻辑 solved 为最终完成条件。
7. 最后 AUF 计入 PLL。
8. 七段时间单调且覆盖完整复原时间。
9. 阶段内停顿不会被压缩。
10. 复盘显示七段用时和动作数。
11. 点击普通阶段能跳到该阶段开始前。
12. skipped 阶段显示但不可点击。
13. 时间轴拖动时阶段高亮同步。
14. 3D 魔方、时间轴、动作序列和阶段状态始终一致。
15. 不依赖外部 CFOP 分析服务。
16. `npm test` 全部通过。
17. `npm run build` 成功。

---

## 18. 第二阶段非目标

本阶段暂不实现：

- Roux 阶段检测。
- 盲拧阶段检测。
- CFOP 子阶段识别，例如 EO、CO、CP、EP。
- OLL/PLL case 名称识别。
- lookahead 或转速质量评分。
- 自动判断主观 recognition 与 execution 分界。
- 精确物理手速和转动角速度。
- 云端历史记录。
- 跨设备同步。

这些能力可以在七段检测稳定后进入后续阶段。
