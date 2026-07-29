# Cube Pulse 功能流程

> 本文描述 **当前工作树** 中已经接线的行为，而不是计划文档中的目标设计。
> 快照：`main` 分支，基准提交 `2e4784f`，包含尚未提交的 Phase 2 代码。

## 1. 产品与运行时概览

Cube Pulse 是一个完全运行在浏览器中的 3×3 魔方计时与复盘应用。用户可以用键盘、调试按钮或 Moyu WeiLong V10 AI 蓝牙魔方完成打乱和复原；应用实时维护逻辑魔方状态，在复原后生成带 CFOP 分段、停顿估算和逐步时间戳的记录，并切换到回放页面。

应用没有后端。复原记录只保存在当前 React 页面状态中；`SolveRepository` 虽然预留了持久化接口，当前注入的是空实现。蓝牙设备的 MAC 地址是例外：连接成功后会按浏览器设备 ID 保存到 `localStorage`，用于下次连接。

```mermaid
flowchart LR
    UI["SolvePage<br/>用户操作"]
    INPUT["键盘 / 调试按钮 /<br/>蓝牙输入"]
    CTRL["SolveSessionController<br/>流程编排与状态机"]
    STATE["CubeStateTracker<br/>逻辑魔方状态"]
    PLAYER["CubingPlayerAdapter<br/>3D 动画"]
    CFOP["CFOP Analyzer<br/>阶段检测"]
    RECORD["SolveRecord<br/>内存记录"]
    REPLAY["ReplayController<br/>真实时间轴回放"]

    UI --> INPUT
    INPUT --> CTRL
    CTRL --> STATE
    CTRL --> PLAYER
    STATE --> CFOP
    CTRL --> RECORD
    CFOP --> RECORD
    RECORD --> REPLAY
    REPLAY --> PLAYER
```

关键装配点见 [`src/app/App.tsx`](../src/app/App.tsx#L13-L94)，核心编排接口见 [`src/session/solveSessionController.ts`](../src/session/solveSessionController.ts#L43-L68)。

## 2. 会话状态机

当前会话只有六个状态，没有独立的 `countdown` 状态：

```mermaid
stateDiagram-v2
    [*] --> ready
    ready --> scrambling: 生成或提交打乱
    scrambling --> correcting: 输入与目标打乱不符
    correcting --> scrambling: 偏差已抵消
    scrambling --> inspection: 打乱完成且状态一致
    inspection --> solving: 收到第一转
    solving --> finished: 逻辑魔方已复原
    finished --> ready: 返回或 Reset

    ready --> ready: Reset
    scrambling --> ready: Reset
    correcting --> ready: Reset
    inspection --> ready: Reset
    solving --> ready: Reset
```

| 状态 | 用户可见含义 | 核心行为 |
|---|---|---|
| `ready` | 等待开始 | 可选择输入模式、生成随机打乱或提交手动打乱 |
| `scrambling` | 正在按目标序列打乱 | 逐 token 校验输入并更新 3D/逻辑魔方 |
| `correcting` | 打乱发生偏差 | 计算并显示抵消动作，直到回到已完成的打乱前缀 |
| `inspection` | 正式观察 | 记录观察起点；第一转同时结束观察并开始复原计时 |
| `solving` | 正在复原 | 记录动作时间、更新 CFOP 里程碑、检测 solved |
| `finished` | 已完成 | 生成记录，等待动画追平后进入回放 |

状态定义见 [`src/types/session.ts`](../src/types/session.ts#L10-L17)，状态文案见 [`src/solve/StatusMessage.tsx`](../src/solve/StatusMessage.tsx#L3-L15)。

## 3. 启动与页面切换

### 3.1 启动

1. `main.tsx` 挂载 React `App`。
2. `App` 异步加载 cubing.js 的 3×3 `KPuzzle`，创建 `CubeStateTracker`。
3. `App` 创建唯一的 `SolveSessionController`，并注入：
   - 逻辑状态跟踪器；
   - `NoopSolveRepository`；
   - 完成回调。
4. `SolvePage` 订阅 controller 状态，并把 3D 播放器 adapter 回注给 controller。
5. 初始化失败时显示引擎错误；尚未完成时显示启动状态。

入口见 [`src/main.tsx`](../src/main.tsx#L1-L5)，异步装配见 [`src/app/App.tsx`](../src/app/App.tsx#L19-L48)，逻辑魔方加载见 [`src/cube/cubeStateTracker.ts`](../src/cube/cubeStateTracker.ts#L52-L55)。

### 3.2 从实战页进入回放页

复原完成回调把新 `SolveRecord` 写入 `currentRecord`，并将 `view` 从 `solve` 切为 `replay`。返回实战页时，先执行 `controller.reset()`，再切回 `solve`。这里使用本地状态切换，没有 React Router。

为避免切页时销毁实时页的 3D 实例，`SolvePage` 会被隐藏而不是卸载；`ReplayPage` 则只在回放状态下挂载。见 [`src/app/App.tsx`](../src/app/App.tsx#L71-L93)。

## 4. 发起打乱

用户有两条入口：

- **随机打乱**：`CubingScrambleGenerator` 调用 `randomScrambleForEvent("333")`。
- **手动打乱**：`ManualScrambleGenerator` 先解析并规范化输入，只接受 `moveNormalizer` 支持的动作。

两条入口最终都调用 `controller.beginScramble(scramble)`：

1. 蓝牙模式下先检查设备是否已连接。
2. 清理未完成的定时器。
3. 将打乱字符串解析为 `ScrambleToken[]`。
4. 重置逻辑魔方、蓝牙面映射和 3D 魔方。
5. 保留当前复原方法、输入模式和蓝牙连接信息。
6. 将会话切换为 `scrambling`。

页面入口见 [`src/solve/SolvePage.tsx`](../src/solve/SolvePage.tsx#L50-L83)，生成器见 [`src/scramble/cubingScrambleGenerator.ts`](../src/scramble/cubingScrambleGenerator.ts#L4-L8) 和 [`src/scramble/manualScrambleGenerator.ts`](../src/scramble/manualScrambleGenerator.ts#L4-L13)，会话初始化见 [`src/session/solveSessionController.ts`](../src/session/solveSessionController.ts#L172-L203)。

## 5. 输入进入统一动作流

所有输入最终都转换为 `MoveInputEvent`：

```ts
interface MoveInputEvent {
  move: string;
  receivedAt: number;
  effectiveAt?: number;
  source: "keyboard" | "debug-button" | "bluetooth" | "bluetooth-simulator";
  sourceTimestampMs?: number;
  sequence?: number;
}
```

`receivedAt` 是浏览器收到事件的时间；蓝牙输入还可以提供经过设备时钟拟合的 `effectiveAt`，计时逻辑优先使用后者。数据定义见 [`src/types/moves.ts`](../src/types/moves.ts#L25-L38)。

### 5.1 键盘与调试按钮

键盘 adapter 监听 `U D L R F B M S E`；按住 `Shift` 产生逆时针动作，并忽略长按重复、输入框、文本框和按钮上的按键。调试按钮直接构造同一事件类型。二者都调用 `controller.handleInput()`。

接线见 [`src/solve/SolvePage.tsx`](../src/solve/SolvePage.tsx#L28-L45)，键盘映射见 [`src/input/keyboardMoveInput.ts`](../src/input/keyboardMoveInput.ts#L19-L45)。

### 5.2 蓝牙连接与同步

```mermaid
sequenceDiagram
    actor User as 用户
    participant UI as BluetoothConnectionPanel
    participant BLE as MoyuAiV10Input
    participant Cube as 实体魔方
    participant Ctrl as SolveSessionController

    User->>UI: 选择设备
    UI->>BLE: requestDevice()
    BLE->>Cube: Web Bluetooth 选择 WCU_MY32*
    alt 已记住 MAC
        BLE->>BLE: 读取 localStorage
    else 首次连接
        UI->>User: 请求 MAC 地址
    end
    UI->>BLE: connect(mac)
    BLE->>Cube: 建立 GATT / 开启通知
    BLE->>Cube: 请求型号、状态、电量
    Cube-->>BLE: 加密状态包
    BLE->>BLE: 解密并验证初始状态为 solved
    BLE-->>UI: connected
    UI->>Ctrl: setBluetoothConnection()
```

连接只允许广播名以 `WCU_MY32` 开头的设备。MAC 用于构造协议加密参数；握手会读取型号、当前状态和电量，并要求实体魔方在连接前已复原。对应实现见 [`src/input/bluetooth/MoyuAiV10Input.ts`](../src/input/bluetooth/MoyuAiV10Input.ts#L132-L232)。

动作通知的处理流程：

1. 解密 20 字节数据包并做合理性校验。
2. 用包计数器判断新增动作数；一次无法恢复超过 5 个动作时中断记录。
3. 将包内动作和设备间隔倒序还原为发生顺序。
4. `MoyuAiV10Clock` 把设备累计时间拟合到 `performance.now()` 时间轴。
5. 逐动作发出带 `effectiveAt`、设备时间戳和序号的 `MoveInputEvent`。

动作恢复见 [`src/input/bluetooth/MoyuAiV10Input.ts`](../src/input/bluetooth/MoyuAiV10Input.ts#L386-L433)，时钟拟合见 [`src/input/bluetooth/moyuAiV10Clock.ts`](../src/input/bluetooth/moyuAiV10Clock.ts#L7-L42)。

### 5.3 蓝牙面映射、夹层转与双转

蓝牙事件进入会话后还会经过两层归一化：

- `BluetoothFaceMapper` 维护“设备面 → 世界面”的映射，使实体魔方发生整体中层旋转后，后续面动作仍对应屏幕中的逻辑方向。
- 50 ms 内出现的两侧反向动作可合并为 `M`、`S` 或 `E`。
- 180 ms 内同面同方向的连续两转可合并为一个逻辑 `X2`，记录和 CFOP 分析使用合并后的动作。

面映射见 [`src/input/bluetoothFaceMapper.ts`](../src/input/bluetoothFaceMapper.ts#L34-L99)，合并规则见 [`src/input/moveInputCombiner.ts`](../src/input/moveInputCombiner.ts#L4-L114)，会话接线见 [`src/session/solveSessionController.ts`](../src/session/solveSessionController.ts#L522-L666)。

### 5.4 输入守卫

controller 只在 `scrambling`、`correcting`、`inspection`、`solving` 状态接收动作，并拒绝：

- controller 已销毁；
- 输入流已被标记为无效；
- 状态切换定时器尚未结束；
- 输入来源与当前模式不匹配。

每个有效动作都会先更新 `CubeStateTracker`，再追加到 3D 动画，最后按当前会话状态分派到打乱、纠错或计时逻辑。见 [`src/session/solveSessionController.ts`](../src/session/solveSessionController.ts#L533-L590)。

## 6. 打乱校验与纠错

### 6.1 正常打乱

controller 使用当前 `scrambleIndex` 找到目标 token，并交给 `matchScrambleInput()`：

- 输入与目标完全一致：token 标为 `completed`，游标前进。
- 目标是 `X2`、用户只输入了第一转：token 标为 `pending`，等待同面同方向的第二转。
- 其他情况：进入 `correcting`。

token 判断见 [`src/scramble/scrambleMatcher.ts`](../src/scramble/scrambleMatcher.ts#L9-L57)，状态更新见 [`src/session/solveSessionController.ts`](../src/session/solveSessionController.ts#L283-L317)。

所有 token 完成后，controller 不只相信输入序列，还会用逻辑魔方状态与目标打乱状态做一次最终比较：

- 一致且不是 solved：初始化白底、黄底两套 CFOP analyzer，260 ms 后进入观察。
- 一致但结果仍是 solved：回到 `ready`，要求更换打乱。
- 不一致：进入纠错。

双重校验见 [`src/session/solveSessionController.ts`](../src/session/solveSessionController.ts#L218-L264)。

### 6.2 偏差纠错

偏差动作先按相邻同面转动化简，再反转顺序并逐步求逆，得到抵消序列。例如 `R U` 的纠错提示为 `U' R'`。

用户继续转动时，controller 每次都直接比较当前逻辑状态与“已经正确完成的打乱前缀”：

- 已回到前缀状态：清空偏差和纠错提示，返回 `scrambling`。
- 尚未回到：重新化简偏差并计算提示。
- 提示超过 5 步：建议 Reset。

算法见 [`src/scramble/correctionCalculator.ts`](../src/scramble/correctionCalculator.ts#L3-L50)，流程见 [`src/session/solveSessionController.ts`](../src/session/solveSessionController.ts#L266-L351)。

## 7. 观察、计时与自动结束

### 7.1 观察转计时

打乱完成并等待 260 ms 动画稳定后：

1. 状态切到 `inspection`。
2. 记录 `inspectionStartedAt = performance.now()`。
3. 第一转到达时，计算观察时长。
4. 第一转的 `tMs` 固定为 `0`，并将其写入 `solveMoves`。
5. 状态切到 `solving`，后续动作时间都相对第一转计算。

蓝牙事件使用 `effectiveAt`，其他输入使用 `receivedAt`。每个新 `tMs` 都不会小于上一个动作的 `tMs`，保证时间轴单调。见 [`src/session/solveSessionController.ts`](../src/session/solveSessionController.ts#L402-L460)。

### 7.2 逻辑状态与动画状态分离

每个有效动作先同步更新两套状态：

- `CubeStateTracker` 立即应用动作，负责打乱匹配和 solved 判断。
- `CubingPlayerAdapter` 把动作追加到可视动画时间线，负责画面。

因此复原完成不依赖动画是否已经播放完。逻辑跟踪见 [`src/cube/cubeStateTracker.ts`](../src/cube/cubeStateTracker.ts#L19-L50)，3D adapter 见 [`src/cube/cubingPlayerAdapter.ts`](../src/cube/cubingPlayerAdapter.ts#L98-L132)。

### 7.3 自动结束与双转窗口

逻辑状态变为 solved 后：

- 如果最后一个逻辑动作已经是 `X2`，立即完成。
- 如果最后一个动作是单转，等待 180 ms；这给第二个同面转动留出合并成 `X2` 的机会。
- 窗口内收到可合并动作时继续；收到其他动作时，先按前一个 solved 状态结束，本次新动作不再计入记录。

规则见 [`src/session/solveSessionController.ts`](../src/session/solveSessionController.ts#L463-L520)。

## 8. CFOP 分析与记录生成

### 8.1 CFOP 里程碑

打乱完成时，应用保存打乱后的初始 `CubeState`，同时初始化白底和黄底两个候选 tracker。复原过程中，每个逻辑动作后检查：

1. Cross；
2. F2L 第 1～4 组；
3. OLL；
4. PLL / solved。

F2L 只有在 Cross 已完成后才开始计数，OLL 只有在完整 F2L 后才成立。状态检查见 [`src/cfop/cfopStateInspector.ts`](../src/cfop/cfopStateInspector.ts#L25-L66)，里程碑顺序见 [`src/cfop/cfopProgressTracker.ts`](../src/cfop/cfopProgressTracker.ts#L10-L81)。

完成时，controller 从保存的初始状态和最终 `solveMoves` **重新播放一次分析**，确保双转合并后的动作索引、时间戳和阶段边界一致。随后比较白底与黄底候选，以 F2L4、F2L1、Cross 的完成时间和非零阶段数选择更可信的底色；无法区分时默认白底并写入诊断。见 [`src/session/solveSessionController.ts`](../src/session/solveSessionController.ts#L353-L388) 和 [`src/cfop/detectCfopFrame.ts`](../src/cfop/detectCfopFrame.ts#L28-L76)。

### 8.2 停顿与 Inspect / Execute

相邻动作原始间隔达到 600 ms 时记为一个估算停顿。停顿结束点会减去一段标准转动动画时长，避免把动作执行动画误算为观察。停顿归属到“后一个动作所在的 CFOP 阶段”：

- `step.inspectMs` 加上停顿；
- `step.executeMs` 从阶段总时长中扣除停顿；
- 正式观察时间加到第一个未跳过的阶段。

这是一种基于动作事件间隔的估算，不是实体魔方直接测得的手部停顿。见 [`src/records/timingAnalysis.ts`](../src/records/timingAnalysis.ts#L5-L53) 和 [`src/cfop/createCfopSteps.ts`](../src/cfop/createCfopSteps.ts#L85-L107)。

### 8.3 `SolveRecord`

记录包含：

- 输入模式、设备/协议、计时来源和丢包数；
- 打乱、复原公式、正式观察和总复原时间；
- 停顿、总 Inspect、总 Execute；
- 每个带时间戳的动作；
- Cross、F2L×4、OLL、PLL 七段；
- 检测到的底色、CFOP frame 和诊断信息。

记录组装见 [`src/records/createSolveRecord.ts`](../src/records/createSolveRecord.ts#L7-L75)，完整结构见 [`src/types/records.ts`](../src/types/records.ts#L45-L75)。

记录生成后会调用 `repository.save(record)`，但当前 `NoopSolveRepository.save()` 不做任何事。controller 等待 3D 动画剩余时长加缓冲后再调用完成回调，避免页面在最后一转尚未显示完时切走。见 [`src/session/solveSessionController.ts`](../src/session/solveSessionController.ts#L388-L399) 和 [`src/records/NoopSolveRepository.ts`](../src/records/NoopSolveRepository.ts#L4-L14)。

## 9. 回放

### 9.1 构建回放时间轴

`ReplayPage` 挂载新的 3D adapter 后创建 `ReplayController`：

1. 将打乱设为 setup alg。
2. 将复原公式设为 playback alg。
3. 从 cubing.js indexer 获取每个动画动作的内部起点和时长。
4. 将记录的真实 `tMs` 与 cubing.js 动画时间映射为 `ReplaySegment[]`。
5. 初始暂停在时间 0。

`X2` 等逻辑动作可能在动画层展开为多个动作；adapter 保留“逻辑动作 → 动画动作范围”的映射，因此逐步跳转仍以记录中的逻辑动作索引为准。见 [`src/replay/replayController.ts`](../src/replay/replayController.ts#L43-L72) 和 [`src/cube/cubingPlayerAdapter.ts`](../src/cube/cubingPlayerAdapter.ts#L103-L158)。

### 9.2 播放与跳转

播放使用 `requestAnimationFrame` 推进真实时间：

```text
下一真实时间 = 当前时间 + 帧间隔 × 播放倍速
真实时间      -> 当前动作 / 当前 CFOP 阶段
真实时间      -> cubing.js 动画时间
```

UI 约按 30 FPS 通知 React，但每帧都可以推进 3D 时间。用户可以：

- 播放/暂停；
- 调整为 0.25×、0.5×、1×、1.5×、2×；
- 拖动时间轴；
- 跳到上一步、下一步或某个动作；
- 跳到某个未跳过的 CFOP 阶段起点；
- 播完后从头开始。

时间推进见 [`src/replay/replayController.ts`](../src/replay/replayController.ts#L91-L185)，跳转见 [`src/replay/replayController.ts`](../src/replay/replayController.ts#L187-L215)。

### 9.3 真实时间与动画时间

回放不是把 cubing.js 动画匀速播放到底。`buildReplaySegments()` 为每个动作建立真实区间和 cubing.js 区间：

- 动作发生前保持上一姿态；
- 动作临近记录时间戳时播放视觉转动；
- 真实动作间隔大于视觉转动时长的部分表现为停顿；
- 时间轴拖回过去或从中间继续播放时，统一通过同一个映射恢复画面。

映射算法见 [`src/replay/replayUtils.ts`](../src/replay/replayUtils.ts#L19-L105)。

## 10. Reset 与故障边界

### 10.1 Reset

Reset 可在任意会话状态触发，会：

- 清除状态切换、solved 等待和夹层动作等待定时器；
- 重置逻辑魔方、蓝牙面映射和 3D 魔方；
- 清空打乱、动作、计时、诊断和 CFOP analyzer；
- 保留方法、输入模式及当前蓝牙连接信息；
- 回到 `ready`。

见 [`src/session/solveSessionController.ts`](../src/session/solveSessionController.ts#L89-L121)。

### 10.2 蓝牙中断与丢包

如果蓝牙在打乱、纠错、观察或复原期间断开/报错，连接面板会调用 `invalidateInputStream()`。controller 将输入流标为无效并停止接收后续动作，要求用户 Reset 后重新开始。

包计数器显示一次缺失超过协议可恢复的 5 个动作时，蓝牙 adapter 会累计丢包数、断开连接并报错。见 [`src/solve/BluetoothConnectionPanel.tsx`](../src/solve/BluetoothConnectionPanel.tsx#L42-L67) 和 [`src/input/bluetooth/MoyuAiV10Input.ts`](../src/input/bluetooth/MoyuAiV10Input.ts#L397-L410)。

## 11. 数据所有权与持久化

| 数据 | 所有者 | 生命周期 |
|---|---|---|
| 当前会话状态 | `SolveSessionController` | 页面加载至 controller 销毁；Reset 后重建 |
| 逻辑魔方状态 | `CubeStateTracker` | 与当前会话同步；Reset 后 solved |
| 实时 3D 动画 | `CubingPlayerAdapter` | 对应页面组件挂载期 |
| 当前复原记录 | `App.currentRecord` | 当前页面会话；刷新即丢失 |
| 回放状态 | `ReplayController` | 回放页面挂载期 |
| 已记住的 Moyu MAC | `localStorage` | 跨刷新保留，按 Web Bluetooth device ID 隔离 |

`SolveRepository` 是未来接入 IndexedDB、文件或远程服务的扩展点；当前实现没有历史记录列表、记录恢复或服务端同步。接口见 [`src/records/SolveRepository.ts`](../src/records/SolveRepository.ts#L3-L7)。

## 12. 当前能力边界

- 只有 CFOP 可选；Roux 和盲拧在 UI 中禁用。
- 当前状态机没有 `countdown`，打乱完成后直接进入观察。
- 没有用户账号、网络 API 或远程数据库。
- 复原记录不持久化，刷新页面会丢失。
- 蓝牙实现只针对 Moyu WeiLong V10 AI / `moyu-ai-v10`。
- 停顿和阶段 Inspect 是基于动作时间间隔的估算。
- 静态检查无法证明所有浏览器/设备上的 Web Bluetooth 兼容性；相关行为还取决于安全上下文、浏览器支持和设备固件。

## 13. 推荐阅读顺序

1. [`src/app/App.tsx`](../src/app/App.tsx) — 看依赖如何装配、实战与回放如何切换。
2. [`src/types/session.ts`](../src/types/session.ts) — 先掌握会话状态和运行时数据。
3. [`src/session/solveSessionController.ts`](../src/session/solveSessionController.ts) — 阅读完整主流程和所有状态转换。
4. [`src/solve/SolvePage.tsx`](../src/solve/SolvePage.tsx) — 看 UI 如何订阅状态、发起打乱并接入输入。
5. [`src/cube/cubeStateTracker.ts`](../src/cube/cubeStateTracker.ts) — 理解逻辑状态为何独立于动画。
6. [`src/input/bluetooth/MoyuAiV10Input.ts`](../src/input/bluetooth/MoyuAiV10Input.ts) — 跟踪蓝牙握手、包恢复和设备计时。
7. [`src/cfop/cfopProgressTracker.ts`](../src/cfop/cfopProgressTracker.ts) — 理解七阶段里程碑。
8. [`src/records/createSolveRecord.ts`](../src/records/createSolveRecord.ts) — 看会话、CFOP 和计时分析如何汇总成记录。
9. [`src/replay/replayController.ts`](../src/replay/replayController.ts) — 理解回放状态机。
10. [`src/replay/replayUtils.ts`](../src/replay/replayUtils.ts) — 深入真实时间与 cubing.js 动画时间的映射。
