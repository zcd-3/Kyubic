# 第一阶段：智能魔方实时复原与自定义回放网站实现计划

> 阶段标记：第一阶段（基础实时复原与完整回放）。
>
> 第二阶段将在第一阶段记录和回放能力之上增加 CFOP 七段检测，
> 详见 [`PLAN_PHASE_2.md`](./PLAN_PHASE_2.md)。

## 1. 项目定位

本项目是一个运行在本地的 Vite 网站，用于完成以下完整流程：

```text
生成打乱
    ↓
用户按照打乱顺序操作
    ↓
网站实时验证打乱是否正确
    ↓
倒计时与观察计时
    ↓
记录用户完整复原过程
    ↓
检测魔方是否复原
    ↓
进入项目内自研的回放页面
```

整个功能都放在同一个 Vite 项目中。

当前版本：

- 不使用 Cubeast。
- 不从任何外部平台读取复原数据。
- 不接入之前的 playground。
- 不接入蓝牙智能魔方。
- 使用键盘或页面调试按钮模拟魔方转动。
- 回放功能在当前项目中自行实现。
- 暂时不保存历史记录，但预留存储接口。
- 暂时不检测 Cross、F2L、OLL、PLL。
- 整场复原暂时只作为一个 step。

---

## 2. 推荐技术栈

```text
Vite
React
TypeScript
cubing.js
CSS Modules 或普通 CSS
```

推荐创建方式：

```bash
npm create vite@latest cube-review -- --template react-ts
cd cube-review
npm install
npm install cubing
npm run dev
```

如果项目已经创建，则直接在现有 Vite 项目中实现，不需要重新建项目。

---

## 3. 页面结构

网站包含两个主要界面：

```text
实时复原界面
自定义回放界面
```

它们都属于同一个 Vite 网站。

可以通过应用内部状态切换：

```ts
type AppView = "solve" | "replay";
```

第一版不强制使用 React Router。

简单流程：

```ts
const [view, setView] = useState<AppView>("solve");
const [currentRecord, setCurrentRecord] =
  useState<SolveRecord | null>(null);
```

复原完成后：

```ts
setCurrentRecord(record);
setView("replay");
```

回放页面点击“返回”后：

```ts
setView("solve");
```

---

## 4. 实时复原页面布局

参考布局：

```text
┌─────────────────────────────────────────────────────────────┐
│ CFOP        Roux（暂未支持）        盲拧（暂未支持）          │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│                    当前状态提示                              │
│                                                             │
│              R U2 F' L2 D B2 ...                            │
│                                                             │
│                    3D 魔方                                  │
│                                                             │
│                                      [ Reset ]              │
│                                                             │
│                    计时器                                   │
│                                                             │
│                 调试输入提示                                │
└─────────────────────────────────────────────────────────────┘
```

主要组件：

```text
MethodTabs
StatusMessage
ScrambleDisplay
CubeViewer
TimerDisplay
CountdownOverlay
ResetButton
KeyboardHelp
```

---

## 5. 复原方法选项卡

顶部显示：

- CFOP
- Roux
- 盲拧

当前行为：

- CFOP 默认选中。
- CFOP 可以使用。
- Roux 显示但禁用。
- 盲拧显示但禁用。
- 禁用项显示“暂未支持”。

类型：

```ts
export type SolveMethod = "cfop" | "roux" | "bld";
```

虽然当前只支持 CFOP，但数据结构不要写死为只能保存 CFOP。

---

## 6. 3D 魔方显示

继续使用 cubing.js 负责 3D 魔方渲染。

示例：

```ts
import { TwistyPlayer } from "cubing/twisty";

const player = new TwistyPlayer({
  puzzle: "3x3x3",
  visualization: "3D",
  background: "none",
  controlPanel: "none",
  experimentalDragInput: "auto",
  experimentalMovePressInput: "none",
});
```

要求：

- 魔方显示在页面中央。
- 默认白色朝上。
- 默认绿色朝前。
- 用户可以用鼠标拖动改变观察视角。
- 鼠标拖动只改变镜头。
- 鼠标拖动不能改变魔方块状态。
- 键盘输入动作后，3D 魔方播放对应动画。
- Reset 后立即显示复原状态。

相机角度通过实际画面调整：

```ts
player.cameraLatitude = 25;
player.cameraLongitude = 30;
```

验收以“白上绿前”为准，不要求固定使用上面的数值。

---

## 7. cubing.js 适配层

不要在 React 页面组件中到处直接操作 `TwistyPlayer`。

统一封装：

```text
src/cube/cubingPlayerAdapter.ts
```

接口示例：

```ts
export interface CubingPlayerAdapter {
  mount(container: HTMLElement): void;

  setSetupAlg(alg: string): void;

  setAlg(alg: string): void;

  appendMove(move: string): void;

  setPositionByMoveIndex(index: number): void;

  resetToSolved(): void;

  destroy(): void;
}
```

适配层负责：

- 创建 3D 魔方。
- 设置初始视角。
- 播放单步动画。
- 设置打乱状态。
- 设置回放算法。
- 跳转到指定动作位置。
- Reset。
- 清理 DOM 和监听器。

这样以后 cubing.js 某个实验性 API 发生变化时，只修改一个文件。

---

## 8. 当前输入方式

当前版本不接蓝牙。

使用两种本地调试输入：

### 8.1 键盘输入

建议按键：

| 输入 | 动作 |
|---|---|
| `R` | `R` |
| `Shift + R` | `R'` |
| `U` | `U` |
| `Shift + U` | `U'` |
| `F` | `F` |
| `Shift + F` | `F'` |
| `L` | `L` |
| `Shift + L` | `L'` |
| `D` | `D` |
| `Shift + D` | `D'` |
| `B` | `B` |
| `Shift + B` | `B'` |

第一版可以通过连续输入两次完成双转：

```text
R R → R2
```

也可以额外提供数字键或按钮，直接模拟 `R2`。

### 8.2 页面调试按钮

开发模式下，可以在页面底部显示：

```text
R  R'  R2
U  U'  U2
F  F'  F2
L  L'  L2
D  D'  D2
B  B'  B2
```

这些按钮只用于开发测试。

正式 UI 中可以隐藏。

---

## 9. 输入适配接口

虽然当前只有键盘和按钮，也要使用统一接口，为未来蓝牙输入预留。

```ts
export interface MoveInputAdapter {
  start(): void;

  stop(): void;

  subscribe(
    listener: (event: MoveInputEvent) => void,
  ): () => void;
}
```

事件：

```ts
export interface MoveInputEvent {
  move: string;

  receivedAt: number;

  source: "keyboard" | "debug-button";
}
```

时间统一使用：

```ts
performance.now()
```

示例：

```ts
const event: MoveInputEvent = {
  move: "R",
  receivedAt: performance.now(),
  source: "keyboard",
};
```

未来接入蓝牙时，只增加：

```text
bluetoothMoveInput.ts
```

不需要修改打乱验证、计时和回放逻辑。

---

## 10. 运行时状态机

“不按阶段开发”不代表程序不需要运行状态。

页面行为仍然需要明确的运行状态：

```ts
export type SessionStatus =
  | "ready"
  | "scrambling"
  | "correcting"
  | "countdown"
  | "inspection"
  | "solving"
  | "finished";
```

流程：

```text
ready
  ↓ 生成打乱并开始
scrambling
  ├─ 输入错误
  │      ↓
  │  correcting
  │      ↓ 抵消完成
  │  scrambling
  │
  └─ 打乱完成
         ↓
     countdown
         ↓
     inspection
         ↓ 第一次输入
      solving
         ↓ cubeState 复原
      finished
         ↓
       replay
```

Reset 可以在任何状态触发并返回：

```ts
status = "ready";
```

---

## 11. 会话状态

```ts
export interface SolveSession {
  status: SessionStatus;

  method: SolveMethod;

  scramble: string;

  scrambleTokens: ScrambleToken[];

  scrambleIndex: number;

  pendingScrambleMove: PendingScrambleMove | null;

  deviationMoves: string[];

  correctionMoves: string[];

  inspectionStartedAt: number | null;

  solveStartedAt: number | null;

  inspectionMs: number;

  durationMs: number;

  solveMoves: TimedMove[];

  currentCubeState: CubeState;

  errorMessage: string | null;
}
```

---

## 12. 内部 cubeState

项目需要在页面后台维护一个逻辑魔方状态。

这里的“后台”指浏览器内部逻辑，不是服务器后端。

文件：

```text
src/cube/cubeStateTracker.ts
```

职责：

- 保存当前魔方状态。
- 对状态应用每一步动作。
- Reset 为复原状态。
- 计算目标打乱状态。
- 判断当前状态是否等于目标状态。
- 判断复原阶段是否已经复原。

接口：

```ts
export interface CubeStateTracker {
  reset(): void;

  applyMove(move: string): void;

  applyAlg(alg: string): void;

  isSolved(): boolean;

  matchesScramble(scramble: string): boolean;

  cloneState(): CubeState;
}
```

每次输入：

```ts
cubeStateTracker.applyMove(event.move);
cubePlayer.appendMove(event.move);
```

然后根据当前状态处理：

```ts
if (session.status === "solving") {
  if (cubeStateTracker.isSolved()) {
    finishSolve(event.receivedAt);
  }
}
```

逻辑状态和 3D 动画必须分开。

原因：

- 动画可能还没有播完。
- 动画速度可能变化。
- 页面可能卡顿。
- 复原判断不能依赖动画播放进度。

---

## 13. 打乱生成方案

当前版本暂时不强制确定一种方案。

保留以下可选项。

### 方案 A：cubing.js 随机状态打乱

```ts
import { randomScrambleForEvent } from "cubing/scramble";

const scramble =
  await randomScrambleForEvent("333");
```

优点：

- 打乱质量高。
- 不需要自己维护生成规则。
- 与 cubing.js 技术栈一致。
- 适合正常使用。

缺点：

- 首次生成可能需要加载额外计算资源。
- 调试时每次打乱不同，不方便复现问题。

### 方案 B：固定测试打乱库

```ts
export const presetScrambles = [
  "R U2 F' L2 D B2 R' U F2",
  "R2 U R2 U' F2 D",
  "R2 U2 R2 U2 R2 U2",
];
```

优点：

- 方便调试。
- 方便复现错误。
- 适合测试 `R2`。
- 适合测试错误抵消。
- 适合自动化测试。

缺点：

- 不是真随机。

### 方案 C：手动输入打乱

页面提供文本框：

```text
R U2 F' L2
```

点击“使用此打乱”。

优点：

- 最适合开发测试。
- 可以专门构造边界情况。
- 不依赖任何生成算法。

缺点：

- 正式使用体验一般。

### 方案 D：自行生成随机转动序列

从：

```text
U D L R F B
```

随机生成动作，并避免：

- 连续同面。
- 连续同轴。
- 立即抵消。

优点：

- 实现简单。
- 完全本地。

缺点：

- 只是随机转动序列。
- 不是真正随机状态。
- 打乱质量低于专业生成器。

### 推荐保留方式

定义统一接口：

```ts
export interface ScrambleGenerator {
  generate(): Promise<string>;
}
```

可以实现：

```text
cubingScrambleGenerator.ts
presetScrambleGenerator.ts
manualScrambleGenerator.ts
```

当前版本具体启用哪一种，可以后续选择。
选择A+手动输入打乱，提供窗口手动输入，方便测试

---

## 14. 打乱 token

将打乱字符串解析为独立动作：

```ts
export interface ScrambleToken {
  notation: string;

  status: "remaining" | "pending" | "completed";
}
```

颜色：

| 状态 | 颜色 |
|---|---|
| `remaining` | 白色 |
| `pending` | 黄色 |
| `completed` | 绿色 |

示例打乱：

```text
R U2 F'
```

初始：

```text
R     白色
U2    白色
F'    白色
```

输入 `R`：

```text
R     绿色
U2    白色
F'    白色
```

输入第一个 `U`：

```text
R     绿色
U2    黄色
F'    白色
```

输入第二个 `U`：

```text
R     绿色
U2    绿色
F'    白色
```

---

## 15. 动作标准化

输入动作统一转换为：

```ts
export interface NormalizedMove {
  family: "U" | "D" | "L" | "R" | "F" | "B";

  amount: -1 | 1 | 2;

  notation: string;
}
```

示例：

```text
R   → family=R, amount=1
R'  → family=R, amount=-1
R2  → family=R, amount=2
```

文件：

```text
src/cube/moveNormalizer.ts
```

函数：

```ts
export function normalizeMove(
  move: string,
): NormalizedMove;
```

---

## 16. `R2` 等双转处理

目标打乱可能包含：

```text
R2
```

输入可能是：

```text
R2
```

也可能是：

```text
R
R
```

规则：

1. 目标是 `R2`，输入直接为 `R2`：
   - 立即完成。
   - token 变绿色。

2. 目标是 `R2`，输入第一个 `R`：
   - 暂不判断错误。
   - token 变黄色。
   - 保存 pending。

3. 下一次输入仍是 `R`：
   - 两次合并为 `R2`。
   - token 变绿色。
   - 清除 pending。

4. 输入 `R' R'`：
   - 同样视为完成 `R2`。

5. 第一个输入为 `R`，下一次输入为其他面：
   - 此时确认错误。
   - 第一个 `R` 也计入偏差。

6. 第一个输入为 `R'`，下一次输入为其他面：
   - 同样确认错误。

Pending 结构：

```ts
export interface PendingScrambleMove {
  target: string;

  receivedMoves: string[];

  startedAt: number;
}
```

第一版不设置等待超时。

---

## 17. 打乱正确性判断

文件：

```text
src/scramble/scrambleMatcher.ts
```

接口：

```ts
export interface ScrambleMatchResult {
  type:
    | "completed-token"
    | "pending-token"
    | "wrong-move"
    | "scramble-completed";

  nextTokenIndex: number;

  pendingMove: PendingScrambleMove | null;

  deviationMoves: string[];
}
```

处理原则：

- 只确认已经完整完成的 token。
- `R2` 的第一个 `R` 只能标记 pending。
- pending 未确认前，不能推进到下一个 token。
- 确认错误后，进入抵消模式。
- 打乱全部完成时，还要用 cubeState 检查当前状态。

---

## 18. 错误抵消逻辑

系统保存：

```ts
deviationMoves: string[];
```

例如目标下一步是：

```text
R2
```

用户输入：

```text
R U
```

偏差：

```text
R U
```

抵消序列：

```text
U' R'
```

计算逻辑：

```ts
correctionMoves =
  invertAndSimplify(deviationMoves);
```

文件：

```text
src/scramble/correctionCalculator.ts
```

接口：

```ts
export function calculateCorrection(
  deviationMoves: string[],
): string[];
```

---

## 19. 抵消页面行为

确认输入错误后：

```ts
status = "correcting";
```

暂时隐藏原始打乱。

显示：
红色文本
```text
U' R'
```

用户每输入一步：

1. 更新 cubeState。
2. 更新 3D 动画。
3. 将动作追加到 deviation。
4. 化简 deviation。
5. 重新生成 correction。

如果 deviation 化简为空：

```ts
status = "scrambling";
```

恢复原始打乱显示。

保留此前已经完成的绿色 token。

---

## 20. 抵消长度限制

抵消序列按 HTM 计步：

```text
R  = 1
R' = 1
R2 = 1
```

如果抵消序列长度：

```text
≤ 5
```

则显示完整抵消步骤。

如果：

```text
> 5
```

则显示：

```text
当前偏差超过五步，请点击 Reset 重新开始
```

此时不再显示长抵消序列。

Reset 按钮始终可见。

---

## 21. Reset

Reset 按钮在以下所有状态都必须可用：

- 正在打乱。
- 正在抵消。
- 倒计时。
- 观察中。
- 复原中。
- 复原完成。

点击 Reset 后：

1. 取消当前倒计时。
2. 停止观察计时。
3. 停止复原计时。
4. 清空打乱进度。
5. 清空 pending。
6. 清空偏差。
7. 清空抵消序列。
8. 清空复原动作。
9. 清空时间戳。
10. cubeState 恢复为 solved。
11. 3D 魔方恢复为 solved。
12. 返回 ready 状态。

因为当前没有连接实体魔方，所以不需要处理实体魔方同步问题。

---

## 22. 打乱完成判断

必须同时满足：

1. 所有打乱 token 都已完成。
2. 没有 pending 动作。
3. 没有 deviation。
4. 当前不是 correcting。
5. cubeState 与打乱目标状态一致。

满足后：

```ts
status = "countdown";
```

可以等待大约 200 至 300 毫秒，让最后一步动画显示完整，再开始倒计时。

---

## 23. 倒计时

依次显示：

```text
3
2
1
```

每个数字约一秒。

倒计时结束：

```ts
inspectionStartedAt = performance.now();
status = "inspection";
```

倒计时不计入观察时间。

Reset 必须可以中止倒计时。

---

## 24. 观察计时

观察阶段显示：

```text
观察中

8.42
```

计算：

```ts
inspectionElapsed =
  performance.now() - inspectionStartedAt;
```

使用：

```ts
requestAnimationFrame()
```

刷新显示。

第一版显示到百分之一秒即可。

暂不处理：

- 15 秒限制。
- `+2`。
- DNF。
- WCA 规则。

---

## 25. 第一转开始复原

观察阶段收到第一个输入时：

```ts
const firstMoveAt = event.receivedAt;

inspectionMs =
  firstMoveAt - inspectionStartedAt;

solveStartedAt = firstMoveAt;

status = "solving";
```

第一步保存为：

```ts
{
  index: 0,
  move: event.move,
  tMs: 0,
}
```

必须保证第一转时间戳严格为：

```text
0
```

不能先启动计时器，再稍后记录第一步。

---

## 26. 复原动作记录

```ts
export interface TimedMove {
  index: number;

  move: string;

  tMs: number;
}
```

后续动作：

```ts
const timedMove: TimedMove = {
  index: solveMoves.length,
  move: event.move,
  tMs: event.receivedAt - solveStartedAt,
};
```

要求：

- 第一转 `tMs = 0`。
- 动作顺序正确。
- 时间戳单调递增。
- 时间来源是输入事件。
- 不使用 3D 动画完成时间。
- 不使用 React 渲染完成时间。

---

## 27. 复原计时器

复原阶段显示：

```ts
performance.now() - solveStartedAt
```

格式：

```text
12.38
```

第一版不要求比赛级精度。

暂时优先保证：

- 开始逻辑正确。
- 第一转为 0。
- 动作记录完整。
- 结束判断正确。
- 回放节奏基本符合实际。

计时精度以后再优化。

---

## 28. 复原完成检测

每次输入后：

```ts
cubeStateTracker.applyMove(event.move);
```

如果当前是复原阶段：

```ts
if (
  session.status === "solving" &&
  cubeStateTracker.isSolved()
) {
  finishSolve(event.receivedAt);
}
```

完成时间：

```ts
durationMs =
  lastMoveAt - solveStartedAt;
```

然后：

```ts
status = "finished";
```

立即生成本次复原记录。

---

## 29. 统一复原记录

```ts
export interface SolveRecord {
  id?: string;

  method: SolveMethod;

  scramble: string;

  solutionAlg: string;

  inspectionMs: number;

  durationMs: number;

  moves: TimedMove[];

  steps: SolveStep[];

  createdAt: string;
}
```

Step：

```ts
export interface SolveStep {
  id: string;

  label: string;

  startMoveIndex: number;

  endMoveIndex: number;

  startMs: number;

  endMs: number;
}
```

---

## 30. 当前只生成一个 step

当前不检测：

- Cross。
- F2L。
- OLL。
- PLL。
- AUF。
- 九 step。

整个复原只生成一个 step：

```ts
const fullSolveStep: SolveStep = {
  id: "full-solve",

  label: "完整复原",

  startMoveIndex: 0,

  endMoveIndex: solveMoves.length - 1,

  startMs: 0,

  endMs: durationMs,
};
```

---

## 31. 从实时会话生成记录

文件：

```text
src/records/createSolveRecord.ts
```

函数：

```ts
export function createSolveRecord(
  session: SolveSession,
): SolveRecord {
  const solutionAlg = session.solveMoves
    .map((item) => item.move)
    .join(" ");

  return {
    method: session.method,

    scramble: session.scramble,

    solutionAlg,

    inspectionMs: session.inspectionMs,

    durationMs: session.durationMs,

    moves: session.solveMoves,

    steps: [
      {
        id: "full-solve",
        label: "完整复原",
        startMoveIndex: 0,
        endMoveIndex:
          session.solveMoves.length - 1,
        startMs: 0,
        endMs: session.durationMs,
      },
    ],

    createdAt: new Date().toISOString(),
  };
}
```

项目不存在其他数据来源，因此不需要数据适配层。

---

## 32. 自定义回放页面

回放页面也在当前 Vite 项目中自行实现。

不接入：

- Cubeast。
- 之前的 playground。
- 外部回放页面。

回放页面接收：

```ts
record: SolveRecord
```

布局参考：

```text
┌─────────────────────────────────────────────────────────────┐
│ [返回]                   本次复原                            │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│                    3D 魔方                                  │
│                                                             │
│                    12.38                                    │
│                                                             │
│       [上一步] [播放/暂停] [下一步]                          │
│                                                             │
│       速度：0.25x 0.5x 1x 1.5x 2x                           │
│                                                             │
│       R U R' U' F2 ...                                      │
│                                                             │
│       时间轴                                                │
└─────────────────────────────────────────────────────────────┘
```

---

## 33. 回放初始化

回放初始魔方状态是本次打乱完成后的状态。

```ts
player.setSetupAlg(record.scramble);
```

完整复原算法：

```ts
player.setAlg(record.solutionAlg);
```

初始位置：

```text
第 0 步
```

即：

```text
显示打乱后的魔方
尚未执行任何复原动作
```

---

## 34. 自定义回放控制器

文件：

```text
src/replay/replayController.ts
```

状态：

```ts
export interface ReplayState {
  playing: boolean;

  speed: number;

  currentTimeMs: number;

  currentMoveIndex: number;

  durationMs: number;
}
```

控制接口：

```ts
export interface ReplayController {
  play(): void;

  pause(): void;

  togglePlay(): void;

  seekToTime(timeMs: number): void;

  seekToMove(index: number): void;

  previousMove(): void;

  nextMove(): void;

  setSpeed(speed: number): void;

  reset(): void;
}
```

---

## 35. 回放时间逻辑

回放不是简单按照固定间隔播放动作。

必须使用原始动作时间戳：

```ts
record.moves
```

例如：

```ts
[
  { index: 0, move: "R", tMs: 0 },
  { index: 1, move: "U", tMs: 180 },
  { index: 2, move: "R'", tMs: 470 },
]
```

当回放时间达到某一步的 `tMs` 时，显示该动作。

播放速度影响回放时间推进：

```ts
replayElapsed +=
  realElapsed * playbackSpeed;
```

例如：

```text
0.5x → 慢速
1x   → 原速
2x   → 两倍速
```

建议速度：

```ts
const playbackSpeeds = [
  0.25,
  0.5,
  1,
  1.5,
  2,
];
```

---

## 36. 上一步和下一步

上一步：

```ts
seekToMove(currentMoveIndex - 1);
```

下一步：

```ts
seekToMove(currentMoveIndex + 1);
```

行为：

- 自动暂停。
- 立即显示对应魔方状态。
- 更新时间。
- 更新当前动作高亮。
- 更新进度条。

边界：

```text
最小：打乱完成后的状态
最大：完整复原后的状态
```

---

## 37. 回放时间轴

时间轴范围：

```text
0 ～ durationMs
```

用户拖动时间轴后：

1. 暂停播放。
2. 更新 `currentTimeMs`。
3. 根据时间找到当前动作索引。
4. 更新魔方状态。
5. 更新动作高亮。
6. 更新时间显示。

查找当前动作：

```ts
function findMoveIndexByTime(
  moves: TimedMove[],
  timeMs: number,
): number;
```

第一版可以使用线性查找。

后续数据量变大时再改成二分查找。

---

## 38. 回放魔方状态更新

回放跳转到任意动作时，不能依赖“从当前状态一步一步倒回去”。

推荐方式：

```text
复原状态
  ↓ 应用 scramble
打乱状态
  ↓ 应用前 N 个 solve moves
目标回放状态
```

函数：

```ts
export function buildAlgUntilMove(
  moves: TimedMove[],
  moveIndex: number,
): string;
```

然后：

```ts
player.setSetupAlg(record.scramble);
player.setAlg(partialSolutionAlg);
```

这样：

- 上一步可靠。
- 下一步可靠。
- 任意拖动可靠。
- 不容易产生状态漂移。

---

## 39. 回放动作显示

完整动作序列显示在魔方下方：

```text
R U R' U' F2 ...
```

状态：

| 状态 | 显示 |
|---|---|
| 已播放 | 低亮或绿色 |
| 当前动作 | 黄色高亮 |
| 未播放 | 白色 |

点击某一个动作：

```ts
seekToMove(index);
```

第一版所有动作属于同一个 step：

```text
完整复原
```

---

## 40. 回放结束

回放时间到达：

```ts
record.durationMs
```

或最后一个动作后：

```ts
playing = false;
```

魔方停留在复原状态。

用户可以：

- 再次播放。
- 回到开头。
- 上一步。
- 拖动时间轴。
- 返回实时复原页面。

---

## 41. 本地记录预留

当前不保存历史记录。

定义：

```ts
export interface SolveRepository {
  save(record: SolveRecord): Promise<void>;

  getById(
    id: string,
  ): Promise<SolveRecord | null>;

  list(): Promise<SolveRecord[]>;
}
```

当前实现：

```ts
export class NoopSolveRepository
  implements SolveRepository {
  async save(
    record: SolveRecord,
  ): Promise<void> {
    return;
  }

  async getById(
    id: string,
  ): Promise<SolveRecord | null> {
    return null;
  }

  async list(): Promise<SolveRecord[]> {
    return [];
  }
}
```

复原完成时可以调用：

```ts
await repository.save(record);
```

当前不会真正保存。

后续可以替换为：

- LocalStorage。
- IndexedDB。
- 本地文件。
- 后端数据库。

---

## 42. 建议目录结构

```text
src/
├─ app/
│  ├─ App.tsx
│  └─ appView.ts
│
├─ cube/
│  ├─ cubingPlayerAdapter.ts
│  ├─ cubeStateTracker.ts
│  ├─ moveNormalizer.ts
│  └─ cubeTypes.ts
│
├─ input/
│  ├─ MoveInputAdapter.ts
│  ├─ keyboardMoveInput.ts
│  └─ debugButtonMoveInput.ts
│
├─ scramble/
│  ├─ ScrambleGenerator.ts
│  ├─ cubingScrambleGenerator.ts
│  ├─ presetScrambleGenerator.ts
│  ├─ manualScrambleGenerator.ts
│  ├─ presetScrambles.ts
│  ├─ scrambleParser.ts
│  ├─ scrambleMatcher.ts
│  └─ correctionCalculator.ts
│
├─ session/
│  ├─ SolveSession.ts
│  ├─ solveSessionController.ts
│  ├─ solveTimer.ts
│  └─ sessionReducer.ts
│
├─ records/
│  ├─ SolveRecord.ts
│  ├─ createSolveRecord.ts
│  ├─ SolveRepository.ts
│  └─ NoopSolveRepository.ts
│
├─ solve/
│  ├─ SolvePage.tsx
│  ├─ MethodTabs.tsx
│  ├─ ScrambleDisplay.tsx
│  ├─ SolveCubeViewer.tsx
│  ├─ TimerDisplay.tsx
│  ├─ CountdownOverlay.tsx
│  ├─ ResetButton.tsx
│  ├─ KeyboardHelp.tsx
│  └─ DebugMovePanel.tsx
│
├─ replay/
│  ├─ ReplayPage.tsx
│  ├─ ReplayCubeViewer.tsx
│  ├─ replayController.ts
│  ├─ ReplayControls.tsx
│  ├─ ReplayTimeline.tsx
│  ├─ ReplayMoveList.tsx
│  └─ replayUtils.ts
│
├─ styles/
│  ├─ global.css
│  ├─ solve.css
│  └─ replay.css
│
└─ types/
   ├─ moves.ts
   ├─ scramble.ts
   ├─ session.ts
   └─ records.ts
```

---

## 43. 关键模块职责

### `cubeStateTracker.ts`

- 维护逻辑魔方状态。
- 应用单步动作。
- 应用整段算法。
- 检测打乱状态。
- 检测复原状态。
- Reset。

### `cubingPlayerAdapter.ts`

- 显示 3D 魔方。
- 设置白上绿前。
- 处理鼠标拖动视角。
- 追加动作动画。
- 设置回放位置。
- Reset。

### `scrambleMatcher.ts`

- 对比当前输入和目标 token。
- 处理普通动作。
- 处理 `R2` pending。
- 确认错误。
- 推进打乱进度。

### `correctionCalculator.ts`

- 保存错误偏差。
- 化简动作。
- 生成抵消序列。
- 判断是否超过五步。

### `solveSessionController.ts`

- 接收所有输入事件。
- 根据状态决定输入用途。
- 管理打乱、倒计时、观察、复原。
- 调用 cubeState。
- 创建 SolveRecord。

### `replayController.ts`

- 播放和暂停。
- 速度控制。
- 时间轴控制。
- 上一步和下一步。
- 根据时间戳确定当前动作。

---

## 44. 实时复原页面文案

### 准备状态

```text
请生成打乱并开始
```

### 打乱中

```text
请按顺序完成打乱
```

### 双转等待

```text
等待完成当前动作
```

### 输入错误

```text
打乱有误，请按提示抵消
```

### 偏差过大

```text
当前偏差超过五步，请点击 Reset 重新开始
```

### 观察中

```text
观察中
```

### 复原中

```text
复原中
```

### 复原完成

```text
复原完成
```

---

## 45. 验收标准

### 项目结构

- [ ] 所有功能运行在同一个 Vite 网站中。
- [ ] 不依赖 Cubeast。
- [ ] 不接入外部 playground。
- [ ] 回放页面由当前项目自行实现。
- [ ] 当前版本不需要服务器后端。
- [ ] 当前版本不接蓝牙。

### 方法选项

- [ ] CFOP 默认选中。
- [ ] Roux 显示但禁用。
- [ ] 盲拧显示但禁用。
- [ ] 禁用项显示“暂未支持”。

### 3D 魔方

- [ ] 默认白色朝上。
- [ ] 默认绿色朝前。
- [ ] 鼠标可以拖动观察。
- [ ] 鼠标拖动不会改变魔方状态。
- [ ] 键盘输入会播放对应动画。
- [ ] Reset 后恢复复原状态。

### 打乱

- [ ] 可以获得一条打乱。
- [ ] 打乱能拆分为 token。
- [ ] 未完成 token 为白色。
- [ ] 已完成 token 为绿色。
- [ ] Pending token 为黄色。
- [ ] cubeState 能验证最终打乱状态。

### 双转

- [ ] `R2` 可以直接输入完成。
- [ ] `R R` 可以完成 `R2`。
- [ ] `R' R'` 可以完成 `R2`。
- [ ] 第一个 `R` 后不会立即报错。
- [ ] 第二步为其他面时确认错误。

### 抵消

- [ ] 错误后隐藏原打乱。
- [ ] 显示正确的抵消步骤。
- [ ] 用户继续转错时重新计算。
- [ ] 抵消完成后恢复原打乱。
- [ ] 抵消不超过五步时正常显示。
- [ ] 超过五步时提示 Reset。

### 倒计时与计时

- [ ] 打乱完成后显示 3、2、1。
- [ ] 倒计时不计入观察时间。
- [ ] 倒计时结束后开始观察计时。
- [ ] 第一转结束观察。
- [ ] 第一转时间戳严格为 0。
- [ ] 后续时间戳单调递增。
- [ ] cubeState 复原后停止计时。

### 复原记录

- [ ] 能生成完整 SolveRecord。
- [ ] 保存打乱。
- [ ] 保存观察时间。
- [ ] 保存总时间。
- [ ] 保存所有动作。
- [ ] 保存每一步时间戳。
- [ ] 当前只生成一个“完整复原” step。

### 自定义回放

- [ ] 复原结束后进入项目内回放页面。
- [ ] 初始显示打乱后的魔方。
- [ ] 可以播放。
- [ ] 可以暂停。
- [ ] 可以上一步。
- [ ] 可以下一步。
- [ ] 可以改变速度。
- [ ] 可以拖动时间轴。
- [ ] 动作按照原始时间戳播放。
- [ ] 当前动作能够高亮。
- [ ] 点击动作可以跳转。
- [ ] 回放结束时魔方为复原状态。
- [ ] 可以返回实时复原页面。

---

## 46. 必测用例

### 普通打乱

目标：

```text
R U F'
```

输入：

```text
R U F'
```

结果：

- 三个 token 依次变绿。
- 进入倒计时。
- 不进入抵消。

### 双转

目标：

```text
R2 U
```

输入：

```text
R R U
```

结果：

- 第一个 `R` 后 `R2` 变黄。
- 第二个 `R` 后 `R2` 变绿。
- `U` 完成后进入倒计时。

### 双转错误

目标：

```text
R2 U
```

输入：

```text
R F
```

结果：

- 第一个 `R` 后变黄。
- 输入 `F` 后确认错误。
- 抵消为 `F' R'`。

### 抵消继续错误

当前偏差：

```text
R F
```

用户没有输入 `F' R'`，而是输入：

```text
U
```

结果：

- 偏差更新。
- 抵消步骤重新计算。

### 观察计时

倒计时结束后等待约五秒，再输入第一步。

结果：

- `inspectionMs` 约为 5000。
- 第一转 `tMs` 为 0。
- 状态进入 solving。

### 复原完成

用户完成完整复原。

结果：

- cubeState 检测到 solved。
- 停止计时。
- 生成 SolveRecord。
- 自动打开自定义回放页面。

### 回放跳转

在回放页面：

1. 点击下一步。
2. 点击上一步。
3. 拖动时间轴。
4. 点击某个动作。
5. 切换 0.5x 和 2x。

结果：

- 魔方状态正确。
- 时间显示正确。
- 当前动作高亮正确。
- 不出现状态漂移。

---

## 47. 当前版本最终数据流

```text
键盘或调试按钮
        ↓
MoveInputEvent
        ↓
solveSessionController
        ↓
cubeStateTracker
        ├─ 更新逻辑状态
        └─ 检测是否复原
        ↓
cubingPlayerAdapter
        └─ 播放 3D 动画
        ↓
记录 TimedMove
        ↓
createSolveRecord
        ↓
SolveRecord
        ↓
项目内 ReplayPage
        ↓
自定义 replayController
        ↓
cubing.js 3D 回放
```

---

## 48. 当前版本完成定义

满足以下完整流程，即可视为当前版本完成：

```text
打开本地 Vite 网站
    ↓
默认选择 CFOP
    ↓
生成或输入一条打乱
    ↓
通过键盘模拟实际转动
    ↓
3D 魔方同步播放动画
    ↓
打乱步骤实时高亮
    ↓
错误时提供抵消步骤
    ↓
打乱完成后显示 3、2、1
    ↓
记录观察时间
    ↓
第一转开始复原计时
    ↓
记录所有动作和时间戳
    ↓
内部 cubeState 检测复原
    ↓
生成一个完整复原 step
    ↓
进入同一 Vite 项目中的自定义回放页面
    ↓
支持播放、暂停、速度、前后步和时间轴
```
