# 本地设置、蓝牙档案与 BLD 编码（历史记录）

> 实施状态：已于 2026-08-07 完成，并通过全量测试、生产构建和浏览器冒烟验证。原开发节点为 `0.1.1`。
> 计划基线：`main` 分支，提交 `4e73aef`，2026-08-07 当前源码。
> 本文记录 0.1.1 的范围、数据语义、实现顺序和验收标准；实施时保留了工作区原有的未提交修改。

## 1. 版本目标

0.1.1 聚焦三件事：删除大模型功能、改善蓝牙设备与顶部工具栏、开放可自定义的 BLD
字母编码。

1. 完整删除 DeepSeek 和所有大模型请求、配置、界面、类型与记录字段。
2. 保留纯本地的 CFOP Cross/XCross 求解、候选验证、关键块高亮和候选播放。
3. 蓝牙输入改为“本地设备档案 select + 手动连接”；玩家可创建设备并命名，首次连接
   输入 MAC，验证成功后保存在当前浏览器，后续连接不再询问 MAC。
4. “Manual 打乱”由设置开关控制，默认隐藏。
5. 顶部设置按钮移动到 Reset 右侧，Reset 与设置作为一个右对齐区域。
6. BLD 设置支持修改或重置棱、角字母表；自定义字母表参与推荐 code、实际阶段识别和
   DNF 剩余 code 推导。

## 2. 明确不做

- 不删除 `cube-solver`、CFOP Cross/XCross Worker 或独立候选 3D player；这些能力不使用
  大模型。
- 不改现有 Web Bluetooth 选设备流程、Moyu 蓝牙协议、加密、初始同步、设备时钟或动作
  映射。
- 不自动选择或连接蓝牙设备；每次连接仍由玩家点击触发。
- 不增加账号、云同步或跨浏览器设备同步。
- 不增加设备分组、排序、导入导出等管理功能；0.1.1 只支持创建、命名、选择和连接。
- 不增加第二套 BLD encoder；自定义字母表进入现有 encoder。

“Moyu WeiLong V10 AI”中的 `AI` 是硬件型号名称，不是大模型功能，继续保留。

## 3. 删除大模型，保留 Cross/XCross

### 3.1 删除范围

删除完整 DeepSeek 调用链：

```text
设置 AI 开关
  -> ReplayAnalysisPanel AI 按钮
  -> aiComparison 组装玩家与推荐方案
  -> deepSeekClient
  -> /api/deepseek/analyze
  -> Vite DeepSeek proxy
  -> DeepSeek API
  -> aiAnalysis 写回 IndexedDB
```

具体包括：

- 删除 `server/deepseekProxy.ts` 及其测试；
- 删除 `src/ai/`；
- 删除 `src/replay/aiComparison.ts` 及其测试；
- 删除 `BldReplayAiPlaceholder`；
- 从 `ReplayAnalysisPanel` 删除 AI 按钮、文本框、请求状态和历史 AI 候选播放，只保留
  Cross/XCross 两个本地分析入口、候选列表和 `AnalysisCubeViewer`；
- 从 `App`、`ReplayPage`、`SolveRepository` 和 `LocalSolveRepository` 删除
  `saveAiAnalysis` 调用链；
- 从设置 schema 和设置窗口删除 `ai.enabled` 与 AI 区块；
- 从记录类型删除 `AiReplayAnalysis`、`aiAnalysis`、provider/model 等大模型字段；
- 删除 DeepSeek 专用样式、环境变量示例和 Vite proxy 注册；Vite 只保留 React、固定端口
  和 Worker 配置；
- 更新 README、feature flow、版本说明和当前功能边界，不再说明或展示任何大模型能力。

读取旧 IndexedDB 记录时直接忽略并剥离 `aiAnalysis`；不为废弃字段升级数据库或批量重写
记录。其余记录、动作、阶段和时间数据保持不变。仓库不主动删除开发者本机未跟踪的
`.env.local`，但代码不再读取任何 `DEEPSEEK_*` 变量。

### 3.2 必须保留的本地分析链

```text
CFOP 历史记录 scramble
  -> CubeSolverClient
  -> cubeSolverWorker
  -> Cross/XCross 候选与最终状态校验
  -> ReplayAnalysisPanel
  -> 独立 3D 候选播放与关键块高亮
```

保留 `src/analysis/`、`analysisStickering`、`analysisPlayerAdapter`、
`AnalysisCubeViewer` 和 `cube-solver` 依赖。Cross/XCross 不读取 BLD 阶段，也不修改真实
回放 controller。

## 4. 蓝牙设备 select 与本地设备档案

### 4.1 顶部交互

输入方式选择“蓝牙”后，顶部显示：

```text
[设备 select：请选择设备 / 玩家命名的设备…] [新建设备] [连接 / 断开] [状态]
```

- `select` 只列出当前浏览器保存的设备档案，默认停留在“请选择设备”；
- 切换到蓝牙输入时不恢复上次选择、不弹系统窗口、不自动连接；
- 没有选择设备时“连接”禁用；
- 连接成功后显示现有连接状态和电量；
- 连接失败保留设备档案和 MAC，允许再次手动连接，不把普通断线当成身份信息失效。

### 4.2 新建设备

“新建设备”打开一个小窗口，流程固定为：

1. 输入玩家自定义名称；名称去除首尾空格后必须非空，并且不能与已有名称重复。
2. 通过 Web Bluetooth 系统窗口选择 Moyu WeiLong V10 AI。
3. 输入一次 12 位 MAC；复用现有格式、占位值和广播名称后缀校验。
4. 完成 GATT、服务、通知和初始状态验证。
5. 只有首次连接验证成功后才保存设备档案，并自动成为当前 select 值。

建议的最小持久化结构：

```ts
interface BluetoothDeviceProfileV1 {
  name: string; // 玩家命名
  mac: string;  // 稳定标识，规范化的 12 位大写十六进制
}
```

使用单一版本化 `localStorage` key 保存档案列表，并复用
`moyuAiV10Identity.ts` 的 MAC 规范化与校验。不要再维护另一份按名称散落的 MAC 真值；
select 直接使用 MAC 作为档案值。迁移时可读取当前已记住的 MAC，在对应设备首次成功
连接后写入新档案。

### 4.3 后续连接

- 点击“连接”后继续复用现有 `requestDevice()` 和浏览器系统设备选择器；选中设备后使用
  当前档案保存的 MAC，不再次显示 MAC 输入窗口。
- 设备 select 与本地档案只负责提供玩家命名和已验证 MAC，不新增第二条蓝牙连接路径；
  `MoyuAiV10Input` 及其协议实现保持原样。
- 本地站点数据被清除后，设备档案也随之消失；玩家需重新创建，这与现有浏览器本地存储
  边界一致。

## 5. Manual 打乱开关与顶部按钮位置

设置的“显示”区域新增可视开关：

```text
显示 Manual 打乱按钮  [关闭/开启]
```

- 默认关闭；旧设置迁移到 0.1.1 schema 时也默认关闭；
- 关闭时顶部不渲染“Manual 打乱”按钮；
- 开启并保存后才显示按钮，刷新浏览器后保持；
- 继续沿用设置草稿事务：打开设置不重置，未修改时 Save 禁用，Cancel 不改变当前局，
  只有修改并保存后应用设置和 Reset。

顶部按钮顺序调整为：

```text
方法 / 输入 / 蓝牙设备 / Manual（可选）        Reset  设置
```

复用现有 flex 布局，把自动左边距放到 Reset，设置按钮紧跟在 Reset 右侧，不新增独立布局
容器。

## 6. BLD 自定义字母编码

### 6.1 设置入口

盲拧设置中的“编码”不再是禁用的 select，改为：

```text
编码  彳亍编码 / 自定义  [修改] [重置]
```

- “修改”打开独立编码窗口；
- “重置”把设置草稿恢复为当前内置彳亍字母表；
- 重置只修改草稿，不立即写入存储；仍需点击外层设置的 Save；
- 当前字母表已经是默认值时点击重置不产生变更，Save 保持禁用。

### 6.2 编码窗口

窗口显示两列、各 24 个贴纸位置：

| 棱 | 角 |
|---|---|
| `UF` `[A]` | `UFR` `[J]` |
| `FU` `[B]` | `FRU` `[L]` |
| …… | …… |

每个位置标签固定，玩家只编辑其对应的单字符字母。窗口内 Save 只有在内容相对打开时的
字母表发生变化并且全部校验通过后才可点击；Cancel 丢弃本窗口修改并返回外层设置。

保存前必须同时满足：

1. 每一项恰好一个 ASCII 大写字母，规则为 `^[A-Z]$`；
2. 当前棱缓冲块的两个贴纸不显示，其余 22 个棱字母在棱列内无重复；
3. 当前角缓冲块的三个贴纸不显示，其余 21 个角字母在角列内无重复；
4. 棱列与角列之间允许使用相同字母。

错误提示放在对应列，不关闭窗口，也不覆盖玩家输入。

### 6.3 数据与 encoder

将当前 `bldEncoder.ts` 内的 `EDGE_LETTERS`、`CORNER_LETTERS` 导出为唯一默认值，
设置保存完整字母表快照。BLD 设置升级到新版本；旧设置迁移时补入默认彳亍表。

所有编码入口必须从本局 `BldSettings` 读取字母表：

```text
encodeBldState
encodeBldScramble
detectBldTransitionCode
bldProgressAnalyzer
DNF remaining-code inference
```

不得只修改推荐 code 的显示。运行时实际玩家 step 与 DNF 推导使用该局字母表；写入记录
时只保留玩家 unit 和 DNF 推导 unit，并把 target 转换成 `UF`、`UFR` 这类贴纸位置。
推荐 code 不写入记录，因此以后修改全局字母表不会改变历史 code 的目标语义。

字母表与内置默认值完全一致时显示“彳亍编码”，否则显示“自定义”。不增加可命名的多套
编码方案；需要多方案管理时再扩展。

## 7. 设置 schema

0.1.1 使用新的应用设置版本，保留现有 CFOP 底色、BLD buffer、固定朝向和推荐 code
关闭时间，删除 AI 字段并新增：

```ts
display: {
  bldRecommendedCodeCloseTime: BldRecommendedCodeCloseTime;
  manualScrambleButton: boolean; // default false
}

methods: {
  cfop: { crossColors: CfopCrossColor[] };
  bld: {
    version: 2;
    edgeBuffer: EdgeBufferSticker;
    cornerBuffer: CornerBufferSticker;
    orientation: FixedOrientation;
    letters: {
      edges: Record<EdgeBufferSticker, string>;
      corners: Record<CornerBufferSticker, string>;
    };
  };
}
```

V1/V2 应用设置继续通过现有 normalize 入口迁移：保留有效的非 AI 设置，Manual 默认关闭，
BLD 字母表使用彳亍默认值。无效或重复的持久化字母表整列回退默认值，避免半张表混用。

## 8. 实现顺序

1. **移除大模型边界**：先删 Vite proxy、请求端、AI 类型/仓库/UI，再把
   `ReplayAnalysisPanel` 收敛为纯 Cross/XCross。
2. **升级设置 schema**：删除 AI，加入 Manual 开关和 BLD 字母表；完成旧设置 normalize。
3. **接入 BLD 字母表**：让 encoder、transition detector、analyzer 和记录快照统一读取
   settings，并补最小回归测试。
4. **完成设置 UI**：Manual 开关、编码修改窗口、重置和校验。
5. **完成蓝牙设备档案**：本地 repository、设备 select、首次创建连接与后续重连。
6. **调整顶部布局**：按 `Reset -> 设置` 顺序右对齐，并按开关渲染 Manual。
7. **版本与文档**：升级 `package.json` / lockfile 到 `0.1.1`，更新 README、
   `docs/feature-flows.md` 和 CHANGELOG；Phase 1–6 是 0.1.0 历史记录，保持原样。

## 9. 验收标准

### 9.1 大模型删除

- 仓库不再存在 DeepSeek 请求、代理、提示词、AI 设置、AI 按钮或 AI 记录写回代码；
- 除硬件型号“Moyu WeiLong V10 AI”和历史版本说明外，当前功能文档不再宣称 AI 能力；
- 旧 IndexedDB 记录加载后不再包含 `aiAnalysis`；
- CFOP Cross 与 XCross 仍能生成候选、验证目标状态、切换关键块高亮并独立播放。

### 9.2 蓝牙

- 蓝牙模式显示设备 select、新建设备和连接按钮；键盘模式不显示；
- 可创建至少两个不同名称的本地设备档案，并在 select 中选择；
- 首次创建必须输入并验证 MAC，连接成功前不保存档案；
- 刷新后档案仍存在，后续连接不再出现 MAC 输入；
- 切换到蓝牙模式、刷新页面或选择档案都不会自动连接；
- 连接失败或普通断线不删除已保存档案。

### 9.3 Manual 与布局

- 新安装及旧设置迁移后 Manual 按钮默认隐藏；
- 开启并保存后显示，关闭并保存后隐藏，刷新后状态保持；
- 顶部最右侧顺序固定为 `Reset`、`设置`，两者整体右对齐。

### 9.4 BLD 编码

- 修改窗口隐藏当前缓冲块，显示 22 个棱位置和 21 个角位置；
- 没有修改、存在小写/非字母/空值、或同列重复时 Save 禁用；
- 跨列重复允许保存；
- 重置后字母表与当前 `bldEncoder.ts` 彳亍默认表逐项一致；
- 推荐 code 只保留在当前 session，不写入持久化记录；
- 记录只保存玩家 code 和 DNF 推导补全 code，target 使用贴纸位置而非字母；
- 复盘按玩家当前字母表将 target 转成字母，显示格式与推荐 code 一致，不直接显示位置；
- 修改全局字母表后，旧 BLD 记录的 target 语义保持不变，显示字母随当前设置更新。

### 9.5 最终检查

- 设置 normalize、设备档案、BLD 字母表校验各保留一组最小单元测试；
- BLD encoder 至少有一条“默认表”和一条“自定义表”的端到端回归；
- 现有测试、生产构建和 `git diff --check` 通过；
- 手动检查窄屏顶部栏、两个叠加设置窗口、蓝牙授权取消和刷新后的本地持久化。
