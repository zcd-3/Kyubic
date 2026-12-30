# Kyubic 功能流程

> 本文描述 Kyubic 当前已经接线的行为，而不是未来目标设计。
>
> 后续方向按功能主题记录在 [`ROADMAP.md`](ROADMAP.md)，历史设计与实施记录见
> [`archive/README.md`](archive/README.md)。

## 1. 产品与运行时概览

Kyubic 是一个完全运行在浏览器中的 3×3 魔方计时与复盘应用，支持 CFOP、Roux 与 BLD。
键盘、调试按钮和 Moyu WeiLong V10 AI 蓝牙魔方最终都会产生统一的
动作事件，由 `SolveSessionController` 驱动逻辑魔方、会话状态和记录生成；
`CubingPlayerAdapter` 只负责 3D 动画。

```mermaid
flowchart LR
    UI["SolvePage / 用户操作"]
    INPUT["键盘 / 调试按钮 / 蓝牙"]
    CTRL["SolveSessionController"]
    STATE["CubeStateTracker / 逻辑状态"]
    PLAYER["CubingPlayerAdapter / 动画"]
    CFOP["CFOP Analyzer"]
    ROUX["Roux Progress Analyzer"]
    BLD["BLD Progress Analyzer"]
    RECORD["LocalSolveRepository / IndexedDB"]
    REPLAY["ReplayController / 真实时间回放"]

    UI --> INPUT --> CTRL
    CTRL --> STATE
    CTRL --> PLAYER
    STATE --> CFOP
    CTRL --> ROUX
    CTRL --> BLD
    CFOP --> RECORD
    ROUX --> RECORD
    BLD --> RECORD
    RECORD --> REPLAY --> PLAYER
```

核心装配点是 [`src/app/App.tsx`](../src/app/App.tsx)，会话编排位于
[`src/session/solveSessionController.ts`](../src/session/solveSessionController.ts)。

## 2. 启动、状态与数据所有权

### 2.1 启动链

1. [`src/main.tsx`](../src/main.tsx) 挂载 React `App`。
2. `App` 加载设置、上次选择的模式/输入和历史组别。
3. `App` 创建 `LocalSolveRepository` 和 `BldLibraryRepository`，从 IndexedDB 读取历史记录、
   公式与联想词。
4. `createCubeStateTracker()` 异步加载 3×3 `KPuzzle`。
5. `App` 创建唯一的 `SolveSessionController`，注入记录仓库、CFOP 设置、BLD 设置、
   两种打乱生成器和完成/保存失败回调。
6. `SolvePage` 订阅 controller；选择历史记录或新记录保存成功时，`ReplayPage` 作为非模态
   子窗口打开。

### 2.2 会话状态机

```mermaid
stateDiagram-v2
    [*] --> ready
    ready --> ready: 生成打乱 / 按正确 token 输入
    ready --> correcting: 输入偏离目标
    correcting --> ready: 回到正确前缀
    ready --> inspection: token 与最终 CubeState 都正确
    inspection --> solving: 第一转或拍表开始
    inspection --> correcting: 拍表开始前发生转动
    correcting --> inspection: 回到已核验的打乱状态
    inspection --> ready: 观察阶段 DNF 后重置下一局
    solving --> ready: 自动完成、拍表结束或 DNF
```

当前 `SessionStatus` 只有 `ready`、`correcting`、`inspection` 和 `solving`；打乱正在生成、
可输入或失败由独立的 `scrambleLoadState` 表示，完成后也没有常驻的 `finished` 状态。记录会
交给 App 打开复盘，controller 同时回到 `ready` 准备下一局。

`Reset`、切换方法和修改复原分析设置都会重建运行时状态。切换方法时会清空
`solveInitialState`、分析器、计时器和未完成的边界，防止阶段进度沿用到下一局。

### 2.3 持久化边界

| 数据 | 所有者 | 存储 |
|---|---|---|
| CFOP、Roux、BLD 记录、动作和阶段 | `LocalSolveRepository` | IndexedDB |
| BLD 公式、交换子、联想词与 Knowledge Card 熟悉度 | `BldLibraryRepository` | IndexedDB |
| CFOP 底色、BLD buffer/叠加位/固定朝向/字母表、Manual、拍表开关及按键、悬停与推荐 code 关闭时机 | `AppSettingsRepository` | `localStorage` |
| 当前复原方法、键盘/蓝牙输入、棱角筛选、code 长度上限、专项练习与推荐模式 | `SolvePreferenceRepository` | `localStorage` |
| 最近 5 局 BLD 训练卡 ID 上下文 | `BldRecentTrainingContextRepository` | `localStorage` |
| 历史组别 1–5 | `HistoryGroupRepository` | `localStorage` |
| Moyu 命名设备档案与已验证 MAC | 蓝牙 identity 模块 | `localStorage` |
| 当前会话和 3D 动画 | controller / adapter | 内存 |

现有数据库名和 storage key 仍保留早期的 `cube-pulse` 前缀，以继续读取当前浏览器中的
本地数据；用户可见项目名为 Kyubic。`cube-pulse` IndexedDB 当前为 v4，包含
`solve-records`、`bld-formulas`、`bld-mnemonics` 和 `bld-knowledge-cards` 四个 store；
升级不会重写历史记录。联想词内容使用 V2，可选保存首字基础拼音与 1–4 声；V1 读取后保留
缺失读音状态，旧 `memoryLevel` 字段仍会被忽略。

生产构建由根 scope Service Worker 预缓存入口、JS/Worker chunk、CSS、图片、SVG、字体和
wasm 资源。首次联网完成缓存后，断网冷启动仍可装载应用；用户记录继续由 IndexedDB 与
localStorage 按 origin 管理，不会复制进 Cache Storage，也不会跨域名迁移。

## 3. 统一输入、打乱与计时

### 3.1 输入事件

所有输入最终转换为 `MoveInputEvent`。`receivedAt` 表示浏览器收到事件的时刻；蓝牙还可
提供拟合到浏览器单调时钟的 `effectiveAt`、设备时间戳和包序号。计时优先使用
`effectiveAt`，并保证每个 `tMs` 不小于前一个动作。

蓝牙动作进入业务逻辑前还会经过：

1. 协议解密、包计数和丢包检查；
2. 设备时间轴与 `performance.now()` 的拟合；
3. 固定朝向下的“设备面 -> 逻辑面”映射；
4. 50 ms 窗口内两侧相反转动合成 `M`、`S` 或 `E`；
5. 180 ms 窗口内同面同向转动合成 `X2`。

逻辑动作写入 `CubeStateTracker` 和记录；用于还原蓝牙原始运动的动画动作可单独发送给
`CubingPlayerAdapter`。因此阶段判定使用规范化后的逻辑序列，不依赖动画队列。

选择蓝牙输入时只显示本地命名设备档案，不自动选择或连接。新建设备复用现有系统设备
选择器并要求一次 MAC；验证成功后保存 `{ name, mac }`。后续连接仍由玩家点击并经过同一
`requestDevice()`、加密、初始同步和协议解析链，只是不再询问 MAC。

### 3.2 打乱校验与纠错

打乱 token 匹配只是第一层检查。全部 token 完成后，controller 还会比较当前逻辑
`CubeState` 与目标打乱状态：

- 两者一致且不是 solved：保存本局初始状态，进入 `inspection`；
- 一致但仍 solved：返回 `ready`，要求更换打乱；
- 不一致：进入 `correcting`，根据偏差动作计算抵消序列。

`correcting` 中每次输入后都以实际 `CubeState` 重新判断：回到已完成前缀时退出纠错并继续
等待当前 token；达到“已完成前缀 + 当前 token”时直接完成该 token 并推进；两者都未命中时
才继续更新红色抵消序列。

这个初始状态是局后重放和阶段判定的起点。

### 3.3 观察、复原与结束

自动计时在第一转时记录观察时长并切到 `solving`，该转的 `tMs` 为 0。魔方复原后会等
双转合并窗口或立即结束。观察和复原期间均可点 DNF。

拍表计时在打乱通过校验时立即开始观察。默认使用空格键，可在设置中换键。长按 0.3 秒，
数字变绿后松开即开始复原计时，再按同一个键结束。停表时按魔方状态记录完成或 DNF，
动作时间戳以松开开始键的时刻为起点。观察期间若发生转动，按抵消序列还原到已核验的打乱。

`finishSolve()` 冻结最终动作列表和时长，运行对应分析器，构造
记录，通知 UI，重置下一局，再异步写入 IndexedDB。保存失败时保留记录并提供重试。

## 4. CFOP 与 Roux 流程

### 4.1 CFOP

CFOP 只为设置中选中的白底和/或黄底创建 tracker。打乱完成时保存 `solveInitialState` 和
本局底色快照；结束时使用最终规范化动作列表重新播放一次，避免实时分析结果与双转合并后
的动作索引不一致。

tracker 按依赖顺序检测 Cross、F2L1–F2L4、OLL 和 PLL/solved，并选择进度更可信的底色。
`createSolveRecord()` 将七阶段、阶段停顿、动作时间戳、DNF 状态和诊断写入记录。

复盘页提供：

- 玩家真实时间轴、阶段表和阶段跳转；
- 仅以 `record.scramble` 与候选底色为输入的 Cross/XCross 求解；
- 独立的候选公式 3D 演示器。

Cross/XCross 仅使用 CFOP 打乱和候选底色。

### 4.2 Roux

完赛或 DNF 后，[Roux 分析器](../src/roux/analyzeRouxProgress.ts) 逐步重放最终记录的动作，
检查六种底色与四种相邻首桥侧色的所有组合。First Block 要求一个完整的 1×2×3 桥。
Second Block 要求同底色的对侧桥与首桥同时完整。CMLL 要求两桥完整且顶层四角的朝向和排列
正确，允许顶层整体相差一次 U 层调整。LSE 在整颗魔方复原时完成。M 层中心移动和整颗魔方
转体可以发生在双桥完整期间。[Roux 步骤参考](https://www.speedsolving.com/wiki/index.php?title=Roux_method)

配色按 CMLL、双桥、首桥的动作边界依次比较，优先采用最早达到各阶段的候选。多种配色得到
相同边界时，复盘只显示能确定的颜色。阶段记录区分起始已完成、同一步完成和 DNF 未到达。

## 5. BLD 开局流程

### 5.1 设置与固定朝向

BLD 设置包含：

- 可修改并重置为默认值的彳亍字母表；
- 有方向的棱 buffer 与角 buffer；
- 只保存和展示、尚未接入算法的棱叠加位与角叠加位，且不能与对应 buffer 属于同一物理块；
- 固定的朝上颜色和相邻的朝前颜色；
- 推荐 code 在打乱完成、观察结束或永不自动关闭。

[`src/orientation/fixedOrientation.ts`](../src/orientation/fixedOrientation.ts) 从 24 个合法中心
朝向中解析 `rotationAlg`、设备面映射和每个逻辑面的颜色。这个朝向同时用于打乱、蓝牙、
编码、记录、复盘和 3D 初始视角，是 BLD 的 domain 坐标，不是单纯相机偏好。

### 5.2 筛选打乱与推荐 code

[`src/bld/bldScrambleWorker.ts`](../src/bld/bldScrambleWorker.ts) 在 Worker 中生成并筛选：

- 不筛选；
- 棱块全复原，只练角；
- 角块全复原，只练棱。

“联想词专项练习”通过显式开关叠加在棱角筛选上。弹窗按当前玩家字母表排除 buffer
整块后，分别显示 22 个棱与 21 个角选项；开启时各组至少选一个才能保存。
[`src/bld/bldMnemonicPractice.ts`](../src/bld/bldMnemonicPractice.ts) 分别检查两侧完整二字母
code 的第 1、3、5… 个首字母；第二个字母与奇偶留下的单字母尾码不限。专项开启后，
长度条件由“≤”改为“=”，生成器必须构造与当前选择完全等长的 code；不兼容的首字母、
长度和棱角筛选组合会明确报错，不会缩短 code 或放宽条件。保存变更立即换一把，偏好随刷新
和统一备份恢复；即使两侧全选，只要开关开启，仍使用精确长度。

专项开启时先按所选首字母构造合法 buffer 循环，再校验精确长度，避免极少首字母下反复
随机拒绝造成卡顿；两侧全选时可直接使用通用精确长度构造。专项筛选失败会报错，不会
静默放宽首字母或长度条件。

BLD 打乱面板另有 `Random / Adaptive` solve preference：

- Random 不传推荐上下文，只生成一个合法候选，保持原随机路径；
- Adaptive 生成 64 个合法候选，为每个候选解析并去重 Knowledge Cards，按平均 needScore
  排序后只在 Top 10 内加权随机；新卡、缺失资料和久未出现的卡会提高分数，最近 5 局重复
  则降低分数，但不会永久排除任何卡。

Worker 返回的不是单独字符串，而是同一份
`{ scramble, filter, code, attemptCount, trainingCards }`。因此页面显示的打乱、筛选条件、
彳亍推荐 code 和训练卡快照属于同一个生成结果，不会错配。`Next`、Reset 或方法切换会使旧
请求失效，过时 Worker 结果不能覆盖新打乱。

推荐 code 来自打乱后的完整状态，只用于玩家准备本局。它保存在
`session.bld.solveCode`，不传入 BLD 阶段分析器，也不写入持久化记录。

### 5.3 打乱完成后的快照

当 token 与最终打乱状态都通过校验时，会话保存打乱快照。BLD 还带有开局时选中的训练卡。

```text
solveInitialState = tracker.cloneState()
trainingCards = selectedScramble.trainingCards
```

session 中的 `trainingCards` 只描述 Adaptive 选中的推荐 code，并保留本局采用时的资料
完整度快照；它不直接成为复盘反馈资料。阶段判定发生在本局结束时，由
`finishSolve()` 把 `solveInitialState`、solved 状态、最终 `solveMoves`、时长、结果和本局
设置交给 `analyzeBldProgress()`。

### 5.4 本局反馈与下一把

BLD completed 或 DNF 后，`finishSolve()` 先创建记录并立即开始生成下一把，再打开最新记录的
复盘。反馈区位于“玩家复原 code”下方、玩家序列和回放控件之前，只在这次自动打开期间存在；
从历史打开或刷新页面都不会恢复。completed 默认折叠，关闭时按正常结算；DNF 默认展开联想
问题、公式问题和“其他或不确定”，未明确标记的卡只增加曝光，不降低熟悉度。

反馈卡只从本局实际动作重建：公式取玩家可见阶段链，联想词取独立的隐式 code 链。打乱时的
推荐 code 不写入这两条链，也不能作为重新分析的 fallback。

DNF 手填公式使用该 record 的 BLD 设置快照把两字母 code 映射回稳定 targets，并复用公式
叠加位解析。没有直接公式且原 pair 不含叠加位时拆成两张过渡卡，例如 `YA → YG + GA`。
保存会批量写入新的绝对卡状态，再给 solve 写入一次 `knowledgeFeedback`；重复提交不会重复
增加曝光，失败时保留表单并允许重试。

下一把生成使用反馈前已经取得的 recommendation snapshot，不等待、取消或重算。因此第 n
把反馈不会改变已经选中的第 n+1 把，从第 n+2 把起才参与 Adaptive；Random 始终不读取卡状态。

2026-09-07 在 Windows 本地开发服务器和同一浏览器会话中，以 `Next` 发出请求至按钮重新可用
为一次 Worker 往返（含少量 UI 调度），各取 5 次的中位数：

| 合法候选数 | 中位往返时间 |
|---:|---:|
| 1 | 280 ms |
| 24 | 1,463 ms |
| 64 | 3,925 ms |

64 候选生成期间设置对话框仍可在任务结束前打开，说明计算留在 Worker，没有阻塞主线程；
实际时长会随设备性能、筛选条件和随机状态变化。

## 6. BLD 阶段判定：总原则

BLD step 是“玩家实际动作在两个可信 `CubeState` 之间完成的一个可识别净转换”，不是
预先生成的 code 单元。阶段数量是动态的，标签可以重复，顺序完全取决于玩家实际执行。

同一次逐动作回放维护两个实际边界：可见边界通常在旧边界至少一个未复原块变为复原时推进，
用于阶段、时间、回放和公式。若合法二目标操作本身尚无净进展，分析器先暂存而不提交；下一段
只有与它共享桥接字母、两段合成转换严格等于当前进展转换时，才把两个真实动作边界一起写回。
因此小循环借位中的 `FG + GQ = FQ` 仍显示为 `FG`、`GQ`，而无关公式及其撤销不会被误切。
隐式边界累计至少两个旧的未复原块变为复原时推进，只持久化为 `progress.mnemonicUnits`；上述
例子只生成一个联想词 `FQ`。隐式链直接累计已经由真实状态确认的可见 targets：相邻相同
target 作为连续缓冲交换抵消，所以 `FG + GQ` 约简为 `FQ`；没有相邻桥接的 `GN + XG` 保留为
四目标 `GN XG`，联想词卡再按 pair 生成为 `GN`、`XG`。隐式链不会新增阶段或时间轴节点。

```mermaid
flowchart TD
    A["打乱完成时的 solveInitialState"]
    B["逐个重放最终 canonical solveMoves"]
    C["归一化当前整体朝向"]
    D["计算上个可信边界至当前动作的净变化"]
    E{"能否证明完成了一个实际单元？"}
    F["提交 bld-N：棱XX / 角XX / 奇偶"]
    G["更新 lastTrustedState、剩余状态单元和边界"]
    H{"还有动作？"}
    I["处理朝向尾段 / completed 诊断 / DNF 错误尾段"]
    J["生成玩家 code；DNF 从最后可信状态推导剩余 code"]

    A --> B --> C --> D --> E
    E -- 否 --> B
    E -- 是 --> F --> G --> H
    H -- 是 --> B
    H -- 否 --> I --> J
```

这条链路的核心实现在
[`src/bld/bldProgressAnalyzer.ts`](../src/bld/bldProgressAnalyzer.ts)，两状态精确差分编码在
[`src/bld/bldEncoder.ts`](../src/bld/bldEncoder.ts) 的 `detectBldTransitionCode()`。

## 7. BLD 阶段判定：逐步规则

### 7.1 使用最终规范化动作，而不是原始动画事件

分析器接收 `SolveSession.solveMoves`。这份序列已经完成双转合并，并在蓝牙输入链中把可配对
的外层动作规范化成 `M/S/E` 逻辑事件。这样 `R R` 会作为 `R2` 参与最终分析，蓝牙夹层转
也不会被当作两段彼此无关的阶段。

分析器在结束时离线逐动作重放，原因是只有此时才能确定双转和夹层动作的最终边界。实时 3D
动画仍按原始视觉动作播放，两者职责不同。

### 7.2 同时维护实际状态、分段净变化和可信状态

分析器从打乱后的初始状态开始维护三组关键信息：

| 状态 | 含义 |
|---|---|
| `actualState` | 从打乱局面逐动作重放后的玩家实际 CubeState |
| `segmentDelta` | 从 solved 开始，只应用当前未提交分段动作得到的净变化 |
| `lastTrustedState` | 最近一个已确认阶段结束后的、朝向归一化 CubeState |

此外还保存 `trustedStateUnits`、`trustedChangedCubies`、`trustedThroughMoveIndex` 和当前分段
的动作/时间范围。每提交一个阶段，这组“可信基线”才向前移动。

### 7.3 先归一化整体朝向

蓝牙的夹层动作可能以最多三个外层/夹层事件表现为一次整体转体，而且动作串里未必直接出现
字面上的 `x/y/z`。因此分析器不会简单过滤旋转 notation，而是枚举 24 个整体朝向：

1. 对当前状态尝试合法的 `x/y/z` 组合；
2. 找到中心块回到规范位置的候选；
3. 比较归一化后的中心、棱块和角块状态；
4. 保存用于恢复该朝向的 correction moves。

后续所有“哪些块改变”“是否仍是同一净转换”的判断都在归一化状态上进行。一个已识别阶段
之后最多再向前查看 3 个动作；若它们只改变整体朝向、不改变归一化后的棱角块，就并入当前
阶段，而不是新建阶段或错误尾段。

### 7.4 构造候选净转换

每加入一个动作，分析器检查当前 `segmentDelta` 中改变的 cubie 数量：

| 候选 | 必要形状 |
|---|---|
| 棱单元 | 有 1–3 个棱位置/方向改变，角完全不变 |
| 角单元 | 有 1–3 个角位置/方向改变，棱完全不变 |
| 奇偶 | 棱和角都改变，改变总数为 4，且重新编码后两侧都为奇数目标 |

候选只表示“这段净变化看起来可能是一个单元”，还不能直接提交。分析器会反转当前分段动作
和朝向修正，把候选净变化的逆状态交给同一彳亍 encoder，得到实际目标字母：

- 两个棱目标 -> `棱XX`；
- 两个角目标 -> `角XX`；
- 棱角共同满足奇偶条件 -> `奇偶`。

翻棱和翻角也沿用同一套两字母规则，不另造固定阶段名。

### 7.5 用实际状态差分证明阶段，而不是匹配推荐 code

分析器综合三类只来自玩家当前状态的证据：

1. **精确状态转换**：`detectBldTransitionCode(before, after, settings)` 尝试证明从上个可信
   状态到当前状态恰好等价于 buffer 与两个目标贴纸的交换；只改变棱或只改变角才成立。
2. **剩余状态消费**：分别对上个可信状态和当前实际状态重新运行 encoder；如果当前序列
   正好比之前少一个单元，且其余单元逐项一致，则被消费的第一个单元就是实际候选。
3. **进度约束**：剩余单元数或未复原 cubie 数必须向 solved 方向推进。completed 记录不会
   因为偶然出现一个类似三循环的中间局面，就错误提交一个让进度倒退的阶段。

这些“重新编码”都读取当前 `CubeState`，不是读取开局保存的推荐 code。推荐 code 与实际
标签可以完全不同；测试明确覆盖了生成 `SG` 但实际识别为 `SW`、重排执行顺序，以及实际
结尾为 `QS`/`JS` 等差异案例。

### 7.6 提交可信边界

候选通过后生成：

```text
id: bld-1, bld-2, ...
kind: bld-edge-cycle | bld-corner-cycle | bld-parity
label: 棱XX | 角XX | 奇偶
source: player
动作范围: 上一边界后的第一转 -> 当前边界转
时间范围: 上一边界时间 -> 当前边界时间
```

随后更新 `lastTrustedState`、剩余状态单元、未复原 cubie 数和
`trustedThroughMoveIndex`，清空当前分段，再从下一个动作继续。ID 保证时间顺序稳定；标签
不是 ID，因此同一局允许重复出现相同标签。

### 7.7 DNF 与未识别尾段

DNF 使用“最后可信状态”作为唯一恢复点：

1. 已经确认的阶段保留为 `source: player`；
2. 第一个无法识别的边界之后，不再用滑动窗口越过错误动作寻找偶然匹配；
3. 其后全部动作合并成最多一个 `bld-error`，标签为“错误”；
4. 从 `lastTrustedState` 重新编码仍未完成的单元，标记为 `source: inferred`；
5. `errorStepId` 指向 `bld-error`，`trustedThroughMoveIndex` 保留最后可信动作索引。

因此复盘中的绿色 code 表示玩家实际完成，黄色 code 表示基于最后可信状态的 DNF 推导
补全。黄色部分不反向改名或重排已完成阶段。

若在观察阶段直接 DNF，没有任何动作，也不会制造空的“错误”阶段；全部剩余 code 都是
推导补全。若 completed 记录末尾仍有无法识别的动作，分析器只写入
`bld-completed-unrecognized-tail` 诊断，并把时间范围并入最后阶段，绝不伪造 DNF 错误。

## 8. BLD 记录与计时语义

[`src/records/createBldSolveRecord.ts`](../src/records/createBldSolveRecord.ts) 把检测结果转成与
CFOP 共用的 `SolveStep[]`。BLD 记录保存：

- 固定朝向、buffer、字母表和筛选条件的本局快照；
- 玩家实际 `solutionAlg` 和逐动作时间戳；
- 动态阶段、玩家/推导 code、最后可信索引和错误阶段；code target 在写入时转换成
  `UF`、`UFR` 这类贴纸位置，不保存依赖字母表的显示字母；复盘 code 卡片和阶段表再按
  当前玩家字母表映射，位置标识不直接显示；
- completed/DNF、输入来源、蓝牙诊断和 timing 诊断。

BLD 时间有三个容易混淆的概念：

| 字段/显示 | 语义 |
|---|---|
| 观察 | 打乱完成至复原计时开始，单独显示 |
| 阶段 `Inspect` | 该阶段内部相邻动作间隔达到阈值的估算停顿总和 |
| 阶段 `Execute` | `durationMs - inspectMs` |

停顿由通用 timing analyzer 检测，再按 `pause.beforeMoveIndex` 归属到包含该动作索引的阶段。
观察时间不计入 BLD step 的 Inspect。复盘表与 CFOP 保持相同列：阶段、时间、累计、
Inspect、Execute、步数、TPS、状态。

### 8.1 公式库、联想词库与悬停

顶部 `Reset -> 公式库 -> 联想词库 -> 设置` 组成右侧操作区。公式以
`类型 + 当前缓冲贴纸 + 两个有序目标贴纸` 为稳定键，界面通过当前字母表显示和查询；
联想词直接以两个大写字母 code 为键，不跟随字母表迁移。公式新增会解析并补全展开公式或
交换子，比较两种写法作用后的完整 3×3 状态，并验证公式逆变换确实对应所选目标。

`BldRecommendedCode` 使用 session 中的稳定目标，`BldReplayCode` 使用记录中已有的稳定
目标；两者交给同一个 `BldCodeText` 按相邻两个目标拆分。悬停时，公式按稳定键查询，
联想词按当前显示字母查询。缺少任一资料时显示对应新增按钮；按钮把 code 和已知棱角类型
传给资料库新增表单，但仍由表单完成 hardCode 与公式校验。

熟悉度与评分显示开关彼此独立：前者控制已有资料的 FSRS 百分比，后者控制四档评分按钮。每个 code 单元的一次出现
会保留评分前卡片与评分时间；首次评分写入一条复习，改选其他按钮时从相同基线重算并覆盖，
不会重复增加 `reps`。保存成功后当前按钮高亮；关闭任一显示开关只隐藏对应控件，不关闭推荐。

打乱栏的 code 长度按二字母单元计数，而不是按字母 target 数计数：将棱、角 target 总数
除以 2 后向上取整，奇偶时两侧单字母尾码合计只算 1。界面只提供 1–13；联想词专项关闭时
显示“≤”，其中 1–12 走受约束状态构造，13 表示不限制并直接采样合法随机状态；专项开启时
显示“=”，1–13 都表示必须构造的精确长度。两种模式都只对最终选中状态求解一次。
未启用专项筛选时，受限生成失败会将会话和持久化偏好改为 13 并只重试一次；
13 下再次失败会进入可重试的错误状态。专项筛选开启时不放宽条件。

两套资料库还提供原生表格浏览。公式浏览按当前 buffer 和玩家字母表显示棱 22×22 或角
21×21 矩阵，有数据的格子只显示 SVG 勾选；联想词浏览固定使用当前棱编码的两张 22×22
矩阵，分别编辑 word 与首字基础拼音/声调，并在读音格显示带调预览。
矩阵 code 按“列字母 + 行字母”组成，例如 A 行 C 列对应 `CA`。
玩家编码中不存在的字母不生成行列，对角组合灰置且不计入有效格或完成度；工具栏以原生
进度条和整数百分比显示已填写有效格占比。
两张联想词矩阵共用记录草稿和快照，保存时组合并验证 word 与读音，再在 `bld-mnemonics`
的单个 `readwrite` 事务中清空并重写；失败会保留草稿，成功后一次替换 App 内存数据。

### 8.2 PWA 离线与更新

`vite-plugin-pwa` 在生产构建生成 manifest 与 Service Worker。`PwaStatus` 在预缓存完成后提示
“离线资源已就绪”；检测到新版本时只提供玩家主动触发的更新按钮。进行观察、复原、自动回放、
待保存记录或资料库编辑时更新按钮禁用，Service Worker 不会自行刷新当前会话。注册或缓存
失败是非阻塞提示，不改变在线页面的现有功能；Web Bluetooth 仍要求浏览器支持、安全上下文
和玩家主动选择设备。

## 9. 回放与连续会话

`ReplayController` 使用记录的 `scramble`、`solutionAlg`、`moves[].tMs` 和阶段边界构建真实
时间轴。播放、暂停、倍速、逐动作跳转、逐阶段跳转和双向拖动都映射到同一条时间轴；停顿
区间不会被压缩掉。

BLD 复盘额外显示：

- 生成 code；
- 玩家复原 code：绿色“已完成”和黄色“推导补全”；
- 玩家实际复原序列；
- 动态阶段表和 DNF 的“错误”阶段；

打开复盘时底层 `SolvePage` 不卸载，下一条打乱可以继续生成。下一局仍是 BLD 时，回放窗口
下移，为筛选器、Next 和推荐 code 保留空间。历史记录按 1–5 组过滤；切换组别会关闭不属于
新组的复盘记录。

历史侧栏按时间倒序列出单次成绩和截至该次的 Ao5、Ao12。次数不足时显示 `-`。每组平均
去掉最快和最慢各一次，出现一次 DNF 时将它作为最慢成绩去掉，出现两次及以上则平均为 DNF。
三项成绩分别比较，首次有效成绩和之后每次刷新本组纪录的成绩用绿色星号标出。平纪录保留
最先达成的位置。点击侧栏 Best 或「汇总」中的最佳成绩会定位到对应行，平均成绩还会高亮
该次及之前连续的 5 次或 12 次记录。删除或导入记录后，平均成绩和纪录标记随之重算。

## 10. Reset、设置事务与故障边界

- Reset 清除当前计时器、打乱进度、复原初始状态、阶段分析状态和待结束标记，但保留
  当前方法、输入模式、蓝牙连接与所选历史组。
- 打开设置只暂停输入并编辑草稿；未修改时 Save 禁用，Cancel 不重置当前打乱。
- 保存复原分析设置后关闭复盘并 Reset。拍表和陀螺仪设置在保存后立即生效。
- 切换复原方法时自动 Reset。
- 蓝牙丢包超过可恢复窗口会使输入流失效，避免用不完整动作序列生成可信阶段。
- IndexedDB 保存失败不会假装成功；App 保留待保存记录并提供重试。
- 设置页可导出 `kyubic.local-data` V2 统一备份。导入先校验完整文件，再替换公式、联想词、
  Knowledge Card 和第 1–5 组完整历史记录，并恢复设置、求解偏好和最近 BLD 上下文；旧 V1
  备份仍可导入且不会覆盖历史，蓝牙设备档案不在备份中。
## 11. 当前能力边界

- Roux 与 BLD 在完赛或 DNF 后计算阶段。
- 不使用大模型；Cross/XCross 只服务 CFOP。
- 固定朝向支持所有合法“朝上 + 相邻朝前”组合；统一备份支持本地 JSON 手动设备切换，
  但不提供官方账号、云同步或跨 origin 自动迁移。
- 历史、设置和命名蓝牙设备默认只属于当前浏览器 profile；统一备份不包含蓝牙设备档案。
- 内部仍保留少量兼容旧 CFOP timing/设置数据的 normalizer；当前 BLD 动态 step 不为已删除的
  旧单一 `all` 记录新增兼容分支。

## 12. 推荐阅读顺序

1. [`src/app/App.tsx`](../src/app/App.tsx)：依赖如何装配、历史和复盘如何进入 React 状态。
2. [`src/session/solveSessionController.ts`](../src/session/solveSessionController.ts)：打乱、观察、
   计时、结束以及三种复原方法的分流。
3. [`src/cube/cubeStateTracker.ts`](../src/cube/cubeStateTracker.ts)：逻辑状态为何独立于动画。
4. [`src/input/moveInputCombiner.ts`](../src/input/moveInputCombiner.ts) 与
   [`src/input/bluetoothFaceMapper.ts`](../src/input/bluetoothFaceMapper.ts)：最终逻辑动作从哪里来。
5. [`src/bld/bldProgressAnalyzer.ts`](../src/bld/bldProgressAnalyzer.ts)：BLD 可信边界和 DNF 尾段。
6. [`src/bld/bldEncoder.ts`](../src/bld/bldEncoder.ts)：彳亍编码和实际两状态转换解码。
7. [`src/records/createBldSolveRecord.ts`](../src/records/createBldSolveRecord.ts)：阶段如何转换为记录
   与 Inspect/Execute。
8. [`src/replay/ReplayPage.tsx`](../src/replay/ReplayPage.tsx) 与
   [`src/replay/replayController.ts`](../src/replay/replayController.ts)：记录如何恢复为可交互回放。
9. [`src/bld/bldProgressAnalyzer.test.ts`](../src/bld/bldProgressAnalyzer.test.ts)：推荐 code 与实际
   标签不同、整体转体、奇偶和 DNF 的回归证据。
