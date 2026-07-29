# 第二阶段：Minimalism 界面与 CFOP 七段检测实现计划

## 1. 阶段目标

第二阶段在第一阶段已经完成的实时复原、逻辑 `cubeState`、逐步时间戳和
真实时间回放基础上，实现 CFOP 阶段分析。

本阶段必须完成：

1. 整体界面调整为克制、清晰的 minimalism 风格。
2. 使用一个原生语义的 `select` 显示 CFOP、Roux 和盲拧，不再使用三个并排 tab。
3. Roux 和盲拧保留为不可选的“暂未支持”选项，当前只允许选择 CFOP。
4. 使用一个输入源 `select` 选择“键盘操作”或“蓝牙智能魔方”。
5. 蓝牙模式必须完整支持 Moyu WeiLong V10 AI，不得只提供占位连接按钮。
6. 每次复原输入后，使用逻辑 `cubeState` 判断 CFOP 进度。
7. CFOP 七段检测至少支持白底和黄底。
8. 检测 Cross、F2L、OLL、PLL 四个 CFOP 大阶段。
9. 将 F2L 的四个 pair 分开计算。
10. 每次记录固定生成七个有序阶段：

```text
Cross
F2L 1
F2L 2
F2L 3
F2L 4
OLL
PLL
```

11. 第一转前检查初始打乱状态，已完成的连续前置阶段直接标记为 skipped。
12. 每个阶段分别记录 inspect time、execute time，并生成整局总统计。
13. 复盘页面显示每个阶段的用时、动作范围和完成状态。
14. 点击阶段后暂停播放，并将全局时间轴跳到该阶段开始位置。
15. 当前阶段、已完成阶段和跳过阶段的交互效果与 playground 一致。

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

## 2.1 Minimalism 视觉规范

第二阶段同步收敛正式项目的视觉语言。minimalism 在本项目中的具体含义：

- 页面只保留完成复原和复盘所需的信息层级；
- 使用纯色背景、细边框、充足留白和清晰排版；
- 不使用大面积渐变、玻璃拟态、装饰性发光或厚重阴影；
- 主色只用于当前状态、可交互焦点和时间轴进度；
- 普通文本、次要文本和禁用状态使用稳定的中性色阶；
- 动画只用于状态过渡，不增加与功能无关的装饰动画；
- 桌面端与移动端使用同一视觉语义，不复制两套组件。

建议视觉 token：

```css
:root {
  --surface: #ffffff;
  --surface-subtle: #f6f6f4;
  --text: #171717;
  --text-muted: #737373;
  --line: #dededb;
  --accent: #2563eb;
  --focus: #1d4ed8;
  --radius: 8px;
}
```

深色模式如果保留，也必须继续使用纯色 surface 和细边框，不使用渐变背景。
颜色不是唯一的状态提示；active、completed、skipped 同时通过文字、图标或
边框差异表达。

### 2.2 复原方法选择

将第一阶段的 `MethodTabs` 替换为：

```text
src/solve/MethodSelect.tsx
```

使用带可见标签的原生 `select`：

```tsx
<label>
  复原方法
  <select value={method} onChange={handleMethodChange}>
    <option value="cfop">CFOP</option>
    <option value="roux" disabled>Roux（暂未支持）</option>
    <option value="bld" disabled>盲拧（暂未支持）</option>
  </select>
</label>
```

交互要求：

- 默认值为 CFOP；
- CFOP、Roux、盲拧统一显示在一个 `select` 中；
- Roux、盲拧必须设为 `disabled`，不能通过鼠标或键盘选中；
- 不再显示三个并排方法按钮；
- 下拉框必须支持键盘操作、可见 focus 和屏幕阅读器标签；
- 方法值仍使用 `SolveMethod`，为后续阶段开放 Roux、盲拧留出兼容性；
- 第二阶段不实现 Roux、盲拧的记录入口或阶段检测。

### 2.3 CFOP 底色自动判定

界面不提供底色输入框、按钮或 `select`。玩家只选择复原方法，白底或黄底由系统
根据本局完整的 `cubeState` 变化自动判定。

```ts
export type CfopCrossColor = "white" | "yellow";
```

第二阶段强制支持白底、黄底，不得只实现项目默认颜色。复原期间为白底、黄底各自
维护一套候选 frame 和进度 tracker；复原完成后根据两个候选的实际里程碑选择
本局底色，并把结果固化到记录中。底色判定不读取相机方向，也不改变 3D 魔方的
观察角度或贴纸配色。

系统不得根据以下信息猜测底色：

- 玩家手动选择；
- 相机朝向；
- 第一转的轴；
- 单个面的同色贴纸数量；
- 固定默认值直接覆盖分析结果。

结构上允许未来扩展红、橙、蓝、绿底，但不把其实现列入第二阶段验收范围。

### 2.4 输入源选择

在复原方法选择器旁增加输入源 `select`：

```tsx
<label>
  操作方式
  <select value={inputMode} onChange={handleInputModeChange}>
    <option value="keyboard">键盘操作</option>
    <option value="bluetooth">蓝牙智能魔方</option>
  </select>
</label>
```

```ts
export type InputMode = "keyboard" | "bluetooth";
```

规则：

- 默认使用键盘操作，保证无蓝牙设备时仍可完整使用；
- 只有 idle 状态允许切换输入源；
- 选择键盘时只启动 `KeyboardMoveInput`；
- 选择蓝牙时停止键盘动作监听，避免同一步被两种输入重复提交；
- 蓝牙未连接前不能开始打乱；
- Reset 保留输入源选择，但必须清空本局动作、序号和时钟同步状态；
- 切换输入源时先停止并销毁旧 adapter，再创建新 adapter；
- 两种输入最终都只向会话层输出统一的 `MoveInputEvent`。

### 2.5 蓝牙连接 UI

蓝牙模式显示：

- “连接智能魔方”按钮；
- 当前设备名称；
- 连接状态；
- Moyu AI V10 识别结果；
- 电量（协议可可靠读取时显示）；
- “断开连接”按钮。

```ts
export type BluetoothConnectionState =
  | "unsupported"
  | "idle"
  | "requesting-device"
  | "connecting"
  | "awaiting-mac"
  | "synchronizing"
  | "connected"
  | "disconnected"
  | "error";
```

状态文案必须是纯文本，不仅依赖颜色。`navigator.bluetooth.requestDevice()` 只能由
用户点击触发，页面加载时不得自动弹出系统设备选择器。

浏览器前置条件：

- 运行在 `https://` 或 `localhost` 安全上下文；
- 检测 `navigator.bluetooth` 是否存在；
- 将 `@types/web-bluetooth` 声明为项目直接 devDependency，不依赖 cubing.js 的传递依赖；
- 第二阶段以桌面版 Chromium 浏览器为主要验收环境；
- 不支持 Web Bluetooth 时禁用连接按钮并提示改用键盘操作；
- 不把系统拒绝权限、用户取消选择和协议错误显示成同一种失败。
- V10 协议需要但浏览器无法可靠取得 MAC 时进入 `awaiting-mac`，显示专用窗口。

### 2.6 Moyu WeiLong V10 AI 强制支持

第二阶段的蓝牙验收设备固定包含：

```text
Moyu WeiLong V10 AI
```

当前项目使用的 cubing.js `0.57.1` 的 `connectSmartPuzzle()` 未包含 Moyu adapter，
因此不能仅调用该 API 并宣称支持 V10。新增独立实现：

```text
src/input/bluetooth/
├─ BluetoothMoveInput.ts
├─ MoyuAiV10Input.ts
├─ moyuAiV10Protocol.ts
├─ moyuAiV10Identity.ts
├─ moyuAiV10Clock.ts
└─ bluetoothTypes.ts
```

职责边界：

- `BluetoothMoveInput` 管理连接状态、生命周期和统一事件出口；
- `MoyuAiV10Input` 管理 V10 的 GATT 连接、通知订阅和初始状态同步；
- `moyuAiV10Protocol` 只负责已验证数据包的编码、解码与完整性检查；
- `moyuAiV10Identity` 负责 MAC 规范化、交叉校验和临时身份生命周期；
- `moyuAiV10Clock` 负责设备时钟展开、排序和宿主时钟拟合；
- 会话、CFOP 和回放代码不得直接读取 BLE characteristic。

保留现有通用接口，并增加可连接能力：

```ts
export interface ConnectableMoveInputAdapter
  extends MoveInputAdapter {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  getConnectionState(): BluetoothConnectionState;
  getInitialCubeState(): Promise<CubeState>;
}
```

`start()` 只启动已经建立连接后的事件转发；系统设备选择器必须由 `connect()` 在
按钮点击处理器中触发。

设备识别首先使用经过真机验证的 V10 广播名称前缀，例如 `WCU_MY32`。如果存在
其他 V10 固件名称，只能在取得该固件的真实广播、服务和数据包 fixture 后加入，
不能使用 `acceptAllDevices: true` 或其他品牌的协议 fallback 猜测设备类型。

### 2.7 V10 连接安全

V10 协议涉及设备身份派生和加密初始化，必须 fail closed：

- 设备身份、协议版本或密钥材料无法可靠验证时立即停止连接；
- MAC 只能通过受控的 V10 身份窗口输入和验证，不能在普通设置中随意修改；
- 不使用其他品牌 MAC、固定假 MAC 或“逐个尝试直到成功”的 fallback；
- 只发送连接、状态同步和读取动作所需的 allowlist 命令；
- 禁止发送改名、绑定、固件、校准或其他配置写入命令；
- 加密前后的 opcode、长度和校验不在 allowlist 时不得写入 characteristic；
- 协议异常时断开连接，不继续发送探测包；
- 原始数据包日志默认关闭，调试日志不得包含可复用的设备密钥材料。

必须先用离线 packet fixture 验证编码结果，再使用项目自有或明确授权的 V10
真机测试。任何“连接成功但动作不可信”的状态都不得进入打乱流程。

#### 2.7.1 MAC 地址输入窗口

Web Bluetooth 在部分平台无法向网页提供 V10 加密初始化所需的完整 MAC。仅当
V10 adapter 明确返回 `mac-required` 时，显示模态窗口：

```text
此设备需要 MAC 地址以完成安全连接

MAC 地址
[ CF:30:XX:XX:XX:XX ]

[取消] [验证并连接]
```

交互要求：

- 使用真正的 modal dialog，打开后焦点进入第一个输入框；
- 支持粘贴带冒号、短横线或无分隔符的 MAC，并统一规范化为大写冒号格式；
- MAC 只输入一次，达到完整 12 位十六进制后允许验证；
- 提供简短说明，引导用户从设备包装、可信系统信息或已验证工具读取真实 MAC；
- 不提供其他品牌 MAC、示例完整 MAC 或“一键使用默认值”；
- 取消后回到 disconnected，不发送任何初始化写包；
- 校验失败时保留窗口并显示具体原因；
- 验证成功并开始连接后锁定字段，重新编辑必须先取消当前连接。

```ts
export type MacAddress = string & {
  readonly __brand: "MacAddress";
};

export interface MoyuAiV10IdentityResult {
  mac: MacAddress;
  source: "browser" | "manual";
  verifiedBy: readonly (
    "advertisement"
    | "device-name-suffix"
    | "known-device-fixture"
  )[];
}
```

验证顺序：

1. 严格检查 12 个十六进制字符；
2. 拒绝广播地址、全零地址和明显占位值；
3. 如果 V10 广播名称包含身份后缀，输入 MAC 的尾部必须与其一致；
4. manufacturer data 或已验证 V10 fixture 可提供额外约束时必须同时满足；
5. 设备名称、服务集合或协议版本与 V10 不符时，即使 MAC 格式正确也拒绝；
6. 发送 A1 前必须完成设备名称、服务集合和 MAC 格式校验；A1/A3/A4 返回无法解码时 fail closed，且不得继续发送配置类命令。

手动 MAC 首次验证成功后按 Web Bluetooth `device.id` 保存在当前浏览器：

- 同一浏览器再次选择同一设备时自动复用，不再重复弹出 MAC 窗口；
- 只允许写入本站 `localStorage`，不得写入 URL、日志或 `SolveRecord`；
- 缓存只能在设备成功返回可验证的 info/status 数据后写入；
- 缓存失效或协议校验失败时立即删除，并要求用户重新输入；
- 用户可通过清除本站数据删除已记住的 MAC；
- Reset 可以保留已连接 adapter 和已验证缓存；
- 错误遥测只能记录 `invalid-format`、`suffix-mismatch` 等原因，不能记录原值；
- React error、console 和 diagnostic 不得包含完整 MAC。

### 2.8 初始状态同步

V10 连接完成后先读取并解码完整魔方状态：

1. 将设备状态转换为项目 `CubeState`；
2. 校验 permutation、orientation 和 parity 合法；
3. 要求开始新会话前实体魔方处于 solved；
4. 实体状态不为 solved 时提示玩家手动复原；
5. 不允许直接把逻辑魔方强制改成 solved 来掩盖不同步。

只有设备已连接、状态合法且与逻辑状态一致时，才能生成打乱并进入
`scrambling`。

### 2.9 蓝牙动作、时间戳与去重

V10 的每个已解码动作转换为：

```ts
const event: MoveInputEvent = {
  move,
  receivedAt: performance.now(),
  source: "bluetooth",
  sourceTimestampMs: unwrappedCubeTimestampMs,
  effectiveAt: fittedHostTimestampMs,
  sequence,
};
```

扩展统一事件类型：

```ts
export interface MoveInputEvent {
  // 第一阶段已有字段
  receivedAt: number;          // 宿主实际收到通知的时间
  sourceTimestampMs?: number;  // 展开后的设备时间
  effectiveAt?: number;        // 拟合到宿主单调时钟的动作时间
}
```

会话层生成 `TimedMove.tMs` 时使用 `effectiveAt ?? receivedAt`，同时单独保留
`receivedAt` 与 `sourceTimestampMs` 供审计。键盘事件不设置 `effectiveAt`。

```ts
export interface TimedMove {
  // 第一阶段已有字段
  tMs: number;
  hostReceivedAtMs?: number;
  sourceTimestampMs?: number;
  sequence?: number;
}
```

要求：

- 保留 `R` 与 `R'` 的方向，连续同面动作不能擅自折叠为 `R2`；
- 一个通知中包含多个动作时逐个输出，不能给所有动作相同的逻辑时间；
- 使用设备时间戳和 sequence 排序、去重及检测丢包；
- 保存原始设备时间和宿主接收时间；
- 用单调时钟拟合设备时间到 `performance.now()`，处理设备时钟漂移和回绕；
- canonical `TimedMove.tMs` 必须单调递增；
- 无法恢复顺序、检测到 sequence 缺口或状态校验失败时，当前记录标记无效并停止；
- 不通过猜测动作补齐丢包。

键盘模式继续使用宿主 `performance.now()`；蓝牙模式优先使用校准后的设备时间，
从而避免批量通知将多个真实动作压成同一时间点。两种模式最终沿用同一套阶段
inspect/execute 统计逻辑。

### 2.10 断线与生命周期

- 监听 `gattserverdisconnected`；
- idle 断线只更新状态，允许用户重新点击连接；
- scrambling、inspection 或 solving 中断线时立即停止接收并把当前会话标为
  `invalid-input-stream`；
- 第二阶段不允许断线后无痕续局，重新连接后必须 Reset 并重新打乱；
- 页面卸载、切换输入源和 adapter 销毁时移除通知监听并主动断开；
- 进入复盘只隐藏解题页面，不销毁蓝牙 adapter；从复盘返回继续玩时保持现有
  GATT 连接，仅重置本局动作、计时和 sequence；
- 同一时刻最多存在一个蓝牙连接和一个活动 MoveInputAdapter；
- 禁止在后台循环弹出权限请求或无限自动重连。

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

第二阶段必须提供两个经过测试的 canonical frame：

```ts
export const CFOP_FRAMES: Record<CfopCrossColor, CfopFrame> = {
  white: WHITE_CROSS_FRAME,
  yellow: YELLOW_CROSS_FRAME,
};
```

白底 frame 的 last layer 为黄面，黄底 frame 的 last layer 为白面。两个 frame
必须分别定义 cross edge、四个 F2L slot 和 last layer pieces，不能只替换显示名称
后复用错误的 piece mapping。

检测代码不得把 `patternData` 数组下标散落在 React 组件中；所有 piece、
position 和 orientation 映射集中在：

```text
src/cfop/cfopFrame.ts
```

两个 frame 在复原阶段并行分析，不能在 Cross 刚完成时立即丢弃另一个候选。
因为同一状态可能同时满足白 Cross 和黄 Cross，仅凭第一次 Cross 命中会产生误判。
最终 frame 由复原完成后的候选评分决定，并在写入 `SolveRecord` 时锁定。

新增：

```text
src/cfop/detectCfopFrame.ts
```

```ts
export interface CfopCandidateAnalysis {
  color: CfopCrossColor;
  frame: CfopFrame;
  milestones: readonly CfopMilestone[];
}

export function detectCfopFrame(
  candidates: readonly CfopCandidateAnalysis[],
): CfopCandidateAnalysis;
```

白底与黄底候选的选择按以下稳定顺序比较：

1. `F2L 4` 完成时间更早者优先；
2. 若相同，`F2L 1` 完成时间更早者优先；
3. 若仍相同，Cross 完成时间更早者优先；
4. 若仍无法区分，比较非零时长阶段数量，更多者优先；
5. 完全相同时记录 `ambiguous-cross-color` diagnostic，并使用白底作为确定性的
   最终回退值。

默认白底只允许用于完全相同的歧义回退，不得替代前四项分析。候选评分必须使用
逻辑里程碑时间，不能使用 cubing.js 动画时间。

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
  completionSource: "initial-state" | "move";
}

export interface CfopProgressTracker {
  reset(frame: CfopFrame): void;

  initialize(
    cubeState: CubeState,
  ): readonly CfopMilestone[];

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
分别用白底 frame、黄底 frame 执行 CfopStateInspector.inspect()
    ↓
分别更新两个 CfopProgressTracker
    ↓
判断是否 solved
    ↓
完成时调用 detectCfopFrame() 选出最终候选
    ↓
仅使用最终候选生成七段记录
```

### 6.1 初始打乱状态预检

不能等到第一转后才开始分析。打乱校验完成、进入观察阶段时，使用已经确认的
初始 `cubeState` 分别检查白底和黄底 frame，并用下列虚拟边界初始化候选：

```ts
completedAtMoveIndex = -1;
completedAtMs = 0;
completionSource = "initial-state";
```

如果初始打乱已经满足一个或多个连续的前置阶段，则这些阶段全部直接记为：

```ts
skipped = true;
skippedReason = "initial-state-complete";
durationMs = 0;
moveCount = 0;
```

例如初始打乱已经完成 Cross 和一个 F2L pair：

```text
Cross  → 跳过（初始状态已完成）
F2L 1  → 跳过（初始状态已完成）
F2L 2  → 从第一转开始正常检测
```

初始状态只能跳过从 Cross 开始的连续前缀，不能在前置条件未满足时跳过中间阶段。
如果初始状态已经 solved，则该打乱无有效复原过程：不进入正式计时，提示重新生成
打乱，并记录 `initial-state-solved` diagnostic。

两个 tracker 接收完全相同的 `CubeState`、`TimedMove` 和 move index，但各自使用
不同 frame。任一候选提前完成某个里程碑都不能停止另一个候选的更新；必须持续
并行到整个魔方 solved，才能可靠判定底色。

进度只允许向前：

```text
Cross → F2L 1 → F2L 2 → F2L 3 → F2L 4 → OLL → PLL
```

如果某一步同时完成多个连续里程碑，例如完成 Cross 的动作落下后，状态已经同时
满足 F2L 1，则同一个 move 可以生成一批 milestone。规则固定为：

1. 顺序最靠前的阶段正常完成，并拥有该动作；
2. 同批次中排在它后面的阶段全部直接标记为 `skipped`；
3. skipped 阶段与前一阶段使用相同的 `completedAtMoveIndex` 和
   `completedAtMs`；
4. skipped 阶段的 `durationMs = 0`、`moveCount = 0`；
5. 如果同一步同时完成三个或更多阶段，也只有第一个正常完成，其余全部跳过。

例如：

```text
动作 R' 后同时满足 F2L 2、F2L 3
→ F2L 2 正常完成，R' 计入 F2L 2
→ F2L 3 标记为 skipped
```

“同一步完成”按 `completedAtMoveIndex` 判断，不依赖两个动作恰好拥有相同时间戳。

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

  inputMode: InputMode;
  bluetoothConnectionState: BluetoothConnectionState;
  connectedDevice: {
    protocol: "moyu-ai-v10";
    displayName: string;
  } | null;
  inputStreamValid: boolean;

  cfopCandidates: Record<CfopCrossColor, {
    frame: CfopFrame;
    milestones: CfopMilestone[];
  }>;
  detectedCfopCrossColor: CfopCrossColor | null;
  cfopFrame: CfopFrame | null;
  cfopMilestones: CfopMilestone[] | null;
}
```

复原未结束时：

- `detectedCfopCrossColor === null`；
- `cfopFrame === null`；
- `cfopMilestones === null`；
- 白底、黄底的候选里程碑只保存在 `cfopCandidates`。

复原结束时运行 `detectCfopFrame()`，再把胜出的 color、frame 和 milestones
写入三个最终字段。

Reset 必须同时：

- 清空所有 milestone；
- 清除锁定的 frame；
- 清空白底、黄底两个候选并重置两套 inspector/tracker；
- 清空自动判定结果；
- 不保留上一局的 F2L slot 顺序。
- 清空蓝牙 sequence、设备时钟拟合和丢包 diagnostic；
- 保留当前 `inputMode` 和仍有效的 idle 蓝牙连接；
- 已断线或输入流无效时，不自动恢复为 connected。

打乱阶段和纠错阶段只维护普通 `cubeState`，不生成 CFOP milestone。
打乱校验完成后先执行一次初始状态预检；第一转发生后再记录动作触发的里程碑。
系统不接受玩家底色输入，也不在复原结束前锁定底色。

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

  inspectMs: number;
  executeMs: number;

  moveCount: number;
  skipped: boolean;
  skippedReason?:
    | "initial-state-complete"
    | "same-move-completion";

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

不能只用 `startMs === endMs` 判断跳过。第一转固定为 `tMs = 0`，所以一个实际
包含第一步的 Cross 也可能为零毫秒，但它不是 skipped。

跳过原因按以下优先级计算：

```ts
if (milestone.completionSource === "initial-state") {
  skipped = true;
  skippedReason = "initial-state-complete";
} else if (
  stepIndex > 0 &&
  milestone.completedAtMoveIndex ===
    previousMilestone.completedAtMoveIndex
) {
  skipped = true;
  skippedReason = "same-move-completion";
}
```

初始状态跳过的阶段统一使用：

```ts
startMs = 0;
endMs = 0;
startMoveIndex = 0;
endMoveIndex = -1;
durationMs = 0;
inspectMs = 0;
executeMs = 0;
moveCount = 0;
```

同一动作批量完成时，前一个阶段拥有该动作；后一个阶段使用空动作范围：

```ts
startMs = previousStep.endMs;
endMs = previousStep.endMs;
durationMs = 0;
inspectMs = 0;
executeMs = 0;
moveCount = 0;
skippedReason = "same-move-completion";
```

对于 inclusive 的 move index 表示法，skipped 阶段允许
`startMoveIndex === endMoveIndex + 1`，明确表示空范围。任何读取动作范围的代码
必须先检查 `skipped`，不能对空范围执行数组切片或跳转。

阶段按钮仍显示，但按照 playground 行为禁用，不作为 active step。

### 9.1 各阶段 inspect time 与 execute time

蓝牙动作事件只能给出离散动作及其接收时间，无法直接知道玩家何时开始识别、
何时完成识别。因此第二阶段采用可复现的估算口径，并在 UI 中明确标注“阶段观察
为估算值”。

定义：

- `inspectionMs`：第一阶段已有的正式复原前观察时间，从进入 inspection 到第一转；
- 阶段内 inspect time：该阶段拥有的、达到停顿阈值的无动作间隔；
- execute time：阶段时间扣除阶段内 inspect time 后的剩余时间；
- 初始状态跳过和同一步批量完成后跳过的阶段，两项时间都为 0。

停顿继续复用：

```ts
PAUSE_DETECTION_THRESHOLD_MS = 600;
```

每个 `SolvePause` 通过 `beforeMoveIndex` 归属到“拥有下一动作”的非 skipped 阶段。
这能保证阶段边界后的思考时间归入即将执行的阶段，而不是错误归入刚完成的阶段。
同一 pause 只能属于一个阶段。

对每个非 skipped 阶段：

```ts
const inSolveInspectMs = sumPausesOwnedByStep(step);

step.executeMs = Math.max(
  step.durationMs - inSolveInspectMs,
  0,
);

step.inspectMs = inSolveInspectMs;
```

复原开始前的 `inspectionMs` 统一归入第一个非 skipped 阶段：

```ts
firstNonSkippedStep.inspectMs += record.inspectionMs;
```

因此 Cross 如果在初始打乱中已经完成并被跳过，正式观察时间应归入 F2L 1 或后续
第一个实际执行的阶段，不能归入 skipped Cross。如果所有阶段初始即完成，则按
`initial-state-solved` 拒绝开始，不生成一条无法分摊时间的正常记录。

需要注意：

- 对第一个非 skipped 阶段，`inspectMs + executeMs` 会比时间轴上的
  `durationMs` 多出正式复原前的 `inspectionMs`；
- 对其余阶段，`inspectMs + executeMs === durationMs`；
- 小于停顿阈值的动作间隔计入 execute time；
- `TURN_ANIMATION_DURATION_MS` 仍按第一阶段规则从估算停顿中扣除；
- 不得使用视觉动画播放耗时反推阶段执行时间。

### 9.2 总计字段

`SolveRecord` 增加：

```ts
export interface SolveRecord {
  // 第一阶段已有字段

  inspectionMs: number;
  durationMs: number;
  pauseDurationMs: number;

  totalInspectMs: number;
  totalExecuteMs: number;
  totalSessionMs: number;
  timingEstimateVersion: 1;
}
```

计算规则：

```ts
totalInspectMs =
  inspectionMs + pauseDurationMs;

totalExecuteMs =
  Math.max(durationMs - pauseDurationMs, 0);

totalSessionMs =
  totalInspectMs + totalExecuteMs;
// 等价于 inspectionMs + durationMs
```

必须满足：

```ts
sum(steps.map((step) => step.inspectMs)) === totalInspectMs;
sum(steps.map((step) => step.executeMs)) === totalExecuteMs;
totalInspectMs + totalExecuteMs === totalSessionMs;
```

所有时间统一保存整数毫秒。UI 可以格式化为秒，但不能用格式化后的浮点值重新参与
统计。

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
  timing: {
    inspectionMs: number;
    durationMs: number;
    pauses: readonly SolvePause[];
  },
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
8. 同一 `completedAtMoveIndex` 的连续阶段只有第一个拥有完成动作。
9. 同批次后续阶段全部为 skipped，不能重复计算该动作。
10. `completionSource === "initial-state"` 的前置阶段全部为 skipped。
11. 初始跳过阶段不拥有动作、inspect time 或 execute time。
12. 每个 pause 只分配一次，且分配给拥有 `beforeMoveIndex` 的阶段。
13. 正式 `inspectionMs` 分配给第一个非 skipped 阶段。
14. 阶段 inspect/execute 合计与记录总统计完全一致。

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
  input: {
    mode: InputMode;
    source: "keyboard" | "bluetooth";
    deviceModel?: "Moyu WeiLong V10 AI";
    protocol?: "moyu-ai-v10";
    timingSource: "host" | "device-clock-fitted";
    droppedPacketCount: number;
  };
  steps: SolveStep[];
  cfopFrameId: string;
  detectedCfopCrossColor: CfopCrossColor;
}
```

记录不保存完整 BLE MAC、加密密钥或原始身份材料。设备显示名称只用于当前连接 UI，
如需持久化必须先去除唯一标识后缀。`inputStreamValid === false` 的会话不得保存为
一条正常成绩，只能作为带 diagnostic 的无效草稿。

`detectedCfopCrossColor` 是分析输出，不是玩家配置。复盘可只读显示“白底”或
“黄底”，但不得提供修改控件；若 diagnostic 为 `ambiguous-cross-color`，同时
保留该标记供调试。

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

在当前回放控制区显示紧凑的七阶段列表：

```text
阶段      Inspect    Execute    动作
Cross      12.00s      1.82s       8
F2L 1       0.65s      2.41s      11
F2L 2       0.00s      3.06s      12
F2L 3       跳过       跳过        0
F2L 4       0.82s      3.42s      14
OLL         0.31s      1.13s       7
PLL         0.00s      1.86s       9
```

每项至少显示：

- 阶段名称；
- inspect time；
- execute time；
- 动作数；
- active / completed / skipped 状态。

七阶段列表上方显示本局总统计：

```text
正式观察      12.00s
阶段内观察     1.78s（估算）
总 Inspect    13.78s
总 Execute    13.70s
总计           27.48s
```

“正式观察”和“阶段内观察”必须分开显示，避免把精确计时与基于停顿阈值的估算值
混为一谈。总 Inspect、总 Execute 使用 `SolveRecord` 中已经保存的值，不在 React
组件内重复推导。

视觉要求：

- 使用单层列表或七段横向轨道，不使用厚重卡片堆叠；
- 默认状态使用透明或中性纯色背景；
- active 使用 accent 细边框和轻量纯色底；
- completed 使用低对比度中性底并保留可读文字；
- skipped 降低对比度并明确显示“跳过”；
- hover、focus、active 视觉状态必须不同；
- 窄屏允许横向滚动或改为两列，但阶段顺序不得变化；
- 不以颜色作为唯一的阶段状态信息。

初始状态已完成或同一步完成多个阶段时，skipped 项必须直接显示“跳过”，不显示
`0.00s` 造成“完成得非常快”的误解，也不能响应点击。可通过 tooltip 或次要文本
分别说明“初始状态已完成”和“与上一阶段同一步完成”。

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

正式项目复用 playground 的交互行为，但按本计划的 minimalism 规范独立实现视觉。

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
├─ solve/
│  ├─ MethodSelect.tsx
│  ├─ InputModeSelect.tsx
│  ├─ BluetoothConnectionPanel.tsx
│  └─ MacAddressDialog.tsx
│
├─ input/
│  ├─ MoveInputAdapter.ts
│  ├─ keyboardMoveInput.ts
│  └─ bluetooth/
│     ├─ BluetoothMoveInput.ts
│     ├─ MoyuAiV10Input.ts
│     ├─ moyuAiV10Protocol.ts
│     ├─ moyuAiV10Identity.ts
│     ├─ moyuAiV10Clock.ts
│     └─ bluetoothTypes.ts
│
├─ cfop/
│  ├─ cfopTypes.ts
│  ├─ cfopFrame.ts
│  ├─ detectCfopFrame.ts
│  ├─ cfopStateInspector.ts
│  ├─ cfopProgressTracker.ts
│  ├─ createCfopSteps.ts
│  ├─ cfopStepTiming.ts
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

1. 白底 solved 状态满足 Cross、F2L 4、OLL、PLL。
2. 黄底 solved 状态满足 Cross、F2L 4、OLL、PLL。
3. 白底只有 Cross 完成。
4. 黄底只有 Cross 完成。
5. Cross 缺一条 edge。
6. Cross edge 位置正确但 orientation 错误。
7. 单个 F2L slot 完成。
8. 白底和黄底的四个 slot 分别完成。
9. F2L 全部完成但 OLL 未完成。
10. OLL 完成但 PLL 未完成。
11. PLL 只差 AUF 时不能提前 solved。
12. 白底 frame 不得把黄底 Cross 误判为完成，反之亦然。

### 15.2 progress tracker

至少覆盖：

1. 正常七段依次完成。
2. 一个动作同时完成两个阶段时生成同 move index 的 milestone 批次。
3. F2L pair 完成后被破坏。
4. 两个不同 pair 曾分别完成，但从未同时完成两个，不得误判 F2L 2。
5. 多个 pair 同一步完成时，阶段顺序仍然稳定。
6. milestone 时间和 move index 单调。
7. Reset 后不继承上一局进度。
8. 初始 Cross 已完成时生成 move index `-1`、source `initial-state` 的 milestone。
9. 初始 Cross 和 F2L 1 已完成时，两者都属于初始跳过前缀。
10. 初始 Cross 未完成时，不能单独跳过某个 F2L 阶段。
11. 初始状态 solved 时拒绝开始并生成 diagnostic。

### 15.3 step 生成

至少覆盖：

1. 七段长度和标签固定。
2. 时间范围连续。
3. move range 不重叠。
4. 同一步完成两个阶段时，前一个正常完成，后一个为 skipped。
5. 同一步完成三个阶段时，第一个正常完成，后两个均为 skipped。
6. skipped step 为零时长、零动作且使用空动作范围。
7. 第一转在 `tMs = 0` 完成 Cross 时，Cross 不是 skipped。
8. 同批次的完成动作只计入第一个阶段一次。
9. PLL 包含 AUF。
10. 最终 endMs 等于复原总时长。
11. 检测失败时安全回退。
12. 初始已完成的连续前置阶段全部为 skipped。
13. 初始 skipped 阶段为零 inspect、零 execute、零动作。
14. 初始 skip 之后的第一步仍归入第一个非 skipped 阶段。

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

### 15.5 方法选择与底色自动判定

至少覆盖：

1. 方法 `select` 默认选择 CFOP。
2. `select` 显示 CFOP、Roux、盲拧三个选项。
3. Roux、盲拧均为 disabled，不能通过鼠标或键盘选中。
4. 页面不存在玩家可操作的底色输入控件。
5. 白底解法自动判定为白底，黄底解法自动判定为黄底。
6. 两个候选 Cross 同时满足时，继续分析而不是立即使用默认值。
7. 候选评分依次比较 F2L 4、F2L 1、Cross 和非零时长阶段数。
8. 完全歧义时写入 diagnostic，并稳定回退为白底。
9. Reset 后两个候选、最终 frame 和 milestone 均不残留。
10. 方法 `select` 的原生键盘操作和 focus 状态可用。

### 15.6 阶段与总计时

至少覆盖：

1. 正式复原前 `inspectionMs` 原样保留。
2. pause 按 `beforeMoveIndex` 分配给拥有下一动作的阶段。
3. 跨阶段 pause 归入后一个阶段。
4. 每个 pause 只分配一次。
5. 第一个非 skipped 阶段获得正式 `inspectionMs`。
6. 初始 skipped Cross 不获得正式观察时间。
7. skipped 阶段的 `inspectMs`、`executeMs` 都为 0。
8. 阶段 `executeMs` 不小于 0。
9. 阶段 inspect 合计等于 `totalInspectMs`。
10. 阶段 execute 合计等于 `totalExecuteMs`。
11. `totalSessionMs === inspectionMs + durationMs`。
12. 毫秒整数统计不受 UI 秒数格式化影响。

### 15.7 输入源与蓝牙协议

组件与 adapter 测试至少覆盖：

1. 输入源默认选择键盘操作。
2. `select` 可选择键盘操作或蓝牙智能魔方。
3. 非 idle 状态不能切换输入源。
4. 蓝牙模式启用时键盘动作不会进入会话。
5. 不支持 Web Bluetooth 时显示明确降级提示。
6. 用户取消设备选择不会进入 error 死状态。
7. adapter destroy 后通知监听、订阅和 GATT 连接全部清理。
8. 只有 adapter 返回 `mac-required` 时显示 MAC 窗口。
9. MAC 窗口具备正确的焦点进入、取消和错误提示行为。
10. 取消 MAC 输入不会发送任何 characteristic 写包。

离线 V10 packet fixture 至少覆盖：

1. 已知 V10 广播与协议版本识别。
2. 非 V10 设备和未知固件拒绝连接。
3. 已知安全初始化包的编码结果逐字节一致。
4. 未知或非 allowlist 写命令被拒绝。
5. `R`、`R'`、`R2` 方向和次数解码正确。
6. 单通知多动作按设备时间逐个输出。
7. 重复 sequence 去重。
8. sequence 缺口使输入流失效。
9. 设备时间回绕后仍保持单调。
10. 非法 permutation、orientation 或 parity 拒绝同步。
11. 错误身份材料不得触发 fallback 写入。
12. 冒号、短横线和无分隔符 MAC 均能规范化。
13. 非 12 位十六进制、广播、全零和占位 MAC 被拒绝。
14. 两次手动输入不一致时不得继续。
15. MAC 尾部与设备名称身份后缀不一致时不得继续。
16. 设备名称或主服务不能确认 V10 身份时不得发送初始化写包。
17. 完整 MAC 只允许出现在本站设备缓存中，不出现在记录、URL、日志或 diagnostic 中。

真机验收必须使用 Moyu WeiLong V10 AI，至少覆盖：

1. 从浏览器用户手势完成发现、连接和初始状态同步。
2. 实体魔方非 solved 时不能开始打乱。
3. 完整执行一条打乱，逻辑 `cubeState` 与实体状态一致。
4. 完整执行一次含 prime、double turn 的复原并正确结束。
5. 快速连续转动和单通知多动作不丢步、不乱序。
6. 蓝牙记录正确保存 device timestamp、host timestamp 和 sequence。
7. CFOP 七段、inspect/execute 统计和回放与键盘模式使用同一逻辑。
8. solving 中断线后当前记录失效，不能静默续局。
9. Reset 后重新连接或继续连接不会残留上一局 sequence。
10. 测试期间不发送改名、固件、绑定或其他设备配置命令。
11. 浏览器无法提供 MAC 时，输入真机 MAC 可完成验证并正常连接。
12. 输入错误 MAC 时不能进入 connected；校验失败后删除缓存且不发送任何配置类指令。

---

## 16. 实现顺序

### 16.1 输入源与蓝牙

- 实现 `InputModeSelect` 与 adapter 生命周期切换。
- 实现浏览器能力检测、连接状态 UI 和错误分类。
- 实现条件式 `MacAddressDialog`、MAC 规范化和设备侧交叉验证。
- 用离线 fixture 完成 V10 协议解码、allowlist 写入和时钟处理。
- 实现初始状态同步、sequence 去重、缺口检测和断线失效。
- 完成 V10 真机的打乱、复原、时间戳和回放验收。
- 真机协议通过前不得把蓝牙选项标记为可用。

### 16.2 数据与 frame

- 定义七段 ID、label 和记录类型。
- 建立白底和黄底 canonical `CfopFrame`。
- 实现白底、黄底候选并行跟踪和 `detectCfopFrame()` 评分。
- 为 KPattern piece/position/orientation 映射写校准测试。

### 16.3 状态 predicate

- 实现 Cross。
- 实现四个 F2L slot。
- 实现 OLL。
- 复用 solved 检测实现 PLL。

完成后先运行 predicate 测试。

### 16.4 进度 tracker

- 在观察开始前检查一次初始打乱 `cubeState`。
- 生成初始跳过前缀或拒绝初始 solved 的打乱。
- 在每步之后读取快照。
- 生成单调 milestone。
- 处理同一步多阶段与 pair 被破坏。
- 接入 Reset。

### 16.5 七段记录

- 从 milestone 生成固定七段。
- 分配每阶段 inspect time、execute time。
- 生成总 Inspect、总 Execute 和总计字段。
- 扩展 `SolveRecord`。
- 保留第一阶段完整动作和计时字段。

### 16.6 复盘 UI

- 用 `MethodSelect` 替换 `MethodTabs`。
- 不提供底色输入控件，只读显示系统判定出的白底或黄底。
- 按 minimalism token 收敛页面、控件和状态样式。
- 显示各阶段 Inspect、Execute、动作数和跳过原因。
- 显示正式观察、阶段内观察、总 Inspect、总 Execute 和总计。
- 实现 active/completed/skipped。
- 实现阶段点击跳转。
- 与现有动作序列、停顿标记和时间轴联动。

### 16.7 验收

- 运行单元测试。
- 运行生产构建。
- 用至少三种已知 CFOP 解法人工验收。
- 验证正常解、OLL skip、PLL skip。
- 验证时间轴正向和反向拖动。
- 分别用键盘和 Moyu WeiLong V10 AI 完成端到端验收。

---

## 17. 验收标准

第二阶段完成必须同时满足：

1. 一次正常 CFOP 复原固定生成七段。
2. 页面整体符合本计划定义的 minimalism 视觉规范。
3. CFOP、Roux、盲拧显示在同一个可访问的 `select` 中。
4. Roux、盲拧明确显示“暂未支持”且不可选择。
5. 玩家不需要且不能手动选择 CFOP 底色。
6. 系统能从 `cubeState` 序列自动判定白底或黄底。
7. 白底、黄底均能正确完成完整七段检测。
8. 初始打乱已经完成的连续前置阶段全部标记为 skipped。
9. 初始 skipped 阶段不拥有动作、inspect time 或 execute time。
10. 初始状态 solved 时拒绝开始正常复原记录。
11. 同一步同时完成多个连续阶段时，第一个正常完成，后续阶段全部标记为 skipped。
12. 同批次完成动作只计入第一个阶段，skipped 阶段为零时长、零动作。
13. Cross 只在目标底色四条 edge 位置和方向都正确时完成。
14. F2L 按当前同时完成的 pair 数推进。
15. F2L 1 至 F2L 4 独立计时。
16. OLL 不依赖 PLL permutation。
17. PLL 以逻辑 solved 为最终完成条件。
18. 最后 AUF 计入 PLL。
19. 七段时间单调且覆盖完整复原时间。
20. 阶段内停顿不会被压缩。
21. 每个阶段记录 `inspectMs` 和 `executeMs`。
22. 正式观察时间归入第一个非 skipped 阶段。
23. 阶段 Inspect/Execute 合计分别等于记录总 Inspect/Execute。
24. 总计满足 `totalSessionMs === inspectionMs + durationMs`。
25. 复盘显示七段 Inspect、Execute、动作数和跳过状态。
26. 复盘显示正式观察、阶段内观察、总 Inspect、总 Execute 和总计。
27. 点击普通阶段能跳到该阶段开始前。
28. skipped 阶段显示“跳过”且不可点击。
29. 时间轴拖动时阶段高亮同步。
30. 3D 魔方、时间轴、动作序列和阶段状态始终一致。
31. 操作方式可通过 `select` 选择键盘操作或蓝牙智能魔方。
32. 蓝牙模式必须通过 Moyu WeiLong V10 AI 真机验收。
33. V10 连接后能同步合法初始状态，非 solved 时不能开始打乱。
34. V10 的 prime、double turn、快速连续动作均不丢失方向或顺序。
35. 单个通知内多个动作保留各自的设备时间，不被压成同一时间点。
36. 重复包被去重，sequence 缺口或状态不一致会使当前记录失效。
37. solving 中断线不能静默续局，重连后必须 Reset。
38. 蓝牙实现只发送 allowlist 命令，不猜测身份或尝试其他协议 fallback。
39. 浏览器无法提供 V10 MAC 时显示受控的 MAC 输入窗口。
40. 手动 MAC 只输入一次，并通过设备名称、广播或 fixture 交叉验证。
41. 无法确认 V10 名称、服务或 MAC 格式时不发送初始化；A1/A3/A4 校验失败时立即终止连接。
42. 完整 MAC 仅按设备 ID 保存在本站本地缓存中，不写入记录、URL、日志或 diagnostic。
43. 蓝牙和键盘输入使用同一个会话、CFOP、计时与回放管线。
44. 正常记录保存输入模式、协议、时间来源和丢包计数，不保存密钥或完整 MAC。
45. 不依赖外部 CFOP 分析服务。
46. `npm test` 全部通过。
47. 解题和复盘中的 3D 魔方使用基于鼠标位移增量的相机旋转，不使用 latitude、
    longitude 或任何角度 clamp；水平拖动使用固定竖直轴，垂直拖动使用随水平
    方位变化的横轴，避免累计滚转和轴漂移；朝任意方向反复拖动都可越过极点并
    持续循环旋转，视角操作不得产生魔方动作。
48. 进入复盘及从复盘返回解题页不会销毁已连接的蓝牙 adapter，也不会再次弹出
    设备选择器或 MAC 输入窗口。
49. 正式入口不得用开发态 StrictMode 重复挂载 cubing.js 播放器或蓝牙 adapter；
    其长生命周期副作用只创建和销毁一次。
50. `npm run build` 成功。
51. 设备连续上报的两个同面、同方向四分之一转，在 180ms 合并窗口内必须在
    会话、CFOP 分析和记录中合成为一条 `U2`、`R2` 等逻辑动作；cubing.js
    实时动画仍连续播放两个四分之一转，回放时间轴只对应一条双转记录。
52. V10 只上报六个外层面转，因此中层动作必须由系统在 cubeState 之前推断。
    50ms 内近乎同时收到 `R + L'`、`F + B'`、`U + D'`（各组合顺序不限）
    分别合成为 `M`、`S`、`E`，反向组合分别合成为 `M'`、`S'`、`E'`；
    两个连续同向中层动作可继续合成为 `M2`、`S2`、`E2`。正式项目支持这些
    逻辑动作的状态追踪、CFOP 分析、原样记录与回放动画。
53. 打乱偏差和抵消提示对同层连续动作按四分之一圈取模并输出标准记号：
    `R R R` 必须显示为 `R'`，`M M M` 显示为 `M'`，`S/E` 使用同一规则；
    UI、记录和播放器中不得出现 `R3`、`M3` 等非标准累计记号。
54. 蓝牙六面编号属于设备中心块坐标，不能永久按 3D 空间绝对位置解释。每次合成
    `M/S/E` 后必须更新“设备中心面 → 当前空间面”的映射，再重映射后续外层
    事件的 family，prime/double 后缀保持不变。例如 `M2` 后原始 D（黄中心）
    已位于空间 U，设备上报 `D`、`D'` 必须分别作为 `U`、`U'` 送入打乱匹配、
    cubeState、CFOP 和逻辑记录。Reset 或新一局同步时映射恢复为初始状态。
55. 蓝牙实时显示和逻辑分析使用两条明确隔离的动作流：设备原始 `R L'` 只送入
    实时播放器；经组合与坐标转换得到的 `M` 只送入 cubeState、CFOP 和记录，
    不得再次驱动实时播放器。复盘播放器只读取逻辑记录，因此播放 `M`。例如
    `M2` 后设备原始序列中的 `D` 实时仍播放 `D`，但逻辑记录写入 `U`，最终
    复盘直接播放标准序列 `M2 U`。
56. 正式项目不显示 `3、2、1` 开始倒计时。最后一个打乱动作的动画缓冲结束后
    直接进入 inspection 并开始观察计时；DOM、状态类型和样式中不保留
    countdown overlay 或可达的 countdown 状态。

---

## 18. 第二阶段非目标

本阶段暂不实现：

- Roux 的选择与阶段检测；第二阶段仅在 disabled option 中展示。
- 盲拧的选择与阶段检测；第二阶段仅在 disabled option 中展示。
- 红、橙、蓝、绿底的 CFOP 七段检测。
- Moyu WeiLong V10 AI 以外的智能魔方协议。
- 移动端浏览器的 Web Bluetooth 兼容性保证。
- 使用陀螺仪驱动 3D 相机朝向。
- CFOP 子阶段识别，例如 EO、CO、CP、EP。
- OLL/PLL case 名称识别。
- lookahead 或转速质量评分。
- 精确判断玩家主观 recognition 与 execution 分界；第二阶段仅使用动作间隔阈值估算。
- 精确物理手速和转动角速度。
- 云端历史记录。
- 跨设备同步。

这些能力可以在七段检测稳定后进入后续阶段。
