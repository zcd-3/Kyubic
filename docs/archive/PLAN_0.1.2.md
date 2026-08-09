# Kyubey 0.1.2 功能与实现计划（归档）

> 实施状态：已于 2026-08-09 完成实现与验证，随 0.1.2 发布提交归档。
>
> 规划基线：`main` 分支，提交 `5c23602`（0.1.1，2026-08-08）。
>
> 本文按当前源码路径定义 0.1.2 的数据语义、交互、实现顺序与验收标准。

## 1. 版本目标

0.1.2 增加两套只保存在当前浏览器的 BLD 学习资料，并把资料接入推荐 code 与玩家复原 code 的悬停提示；同时修正本轮开发中发现的 BLD 分段、历史重分析、CFOP 新局坐标重置和长时间显示问题：

1. 在顶部 `Reset` 与“设置”之间增加“公式库”和“联想词库”按钮。
2. 公式库支持按棱/角与当前玩家编码新增、精确查询和编辑公式。
3. 公式记录同时保存展开公式与交换子；只输入一个时自动补全，两个都输入时必须验证等价。
4. 公式的真实索引使用稳定贴纸位置，界面只显示当前玩家字母；修改字母编码后，公式显示和查询同步变化。
5. 联想词库支持按字面 code 新增、精确查询和编辑；联想词不会因为玩家修改编码表而改名或迁移。
6. 两个库使用 IndexedDB 保存 JSON 兼容数据，并分别支持 JSON 导入、导出。
7. 公式与联想词记录都预留 `memoryLevel`，0.1.2 只保存、导入和导出，不提供任何学习逻辑。
8. BLD 设置新增悬停显示开关；推荐 code 与玩家复原 code 的每个完整二字母单元可按设置显示联想词、公式和交换子。
9. 悬停资料缺失时提供对应的快捷新增按钮，直接打开资料库新增态并预填当前 code；公式还要预填棱/角类型。
10. 推荐 code 升级为同时保存稳定贴纸目标和当前显示字母的 V2 内存结构，字母表变化不改变公式键。
11. BLD 分析器补强多翻角、cycle break、偶发非推进循环和 completed 后缀恢复，并提供历史 BLD 记录手动“重新分析并保存”。
12. CFOP 生成新打乱时恢复默认相机视角、逻辑/设备面映射和坐标系；BLD 固定朝向行为保持不变。
13. 计时、历史和回放统一在满 60 秒后显示分钟格式。

## 2. 当前源码基线与改动边界

当前真实路径如下：

```text
App
  -> SolvePage 顶部工具栏
       -> ResetButton
       -> FormulaLibraryDialog / MnemonicLibraryDialog
       -> SettingsDialog
       -> BldRecommendedCode
  -> ReplayPage
       -> BldReplayCode（玩家复原 code）
       -> ReplayStepList（阶段表）
       -> BLD 重新分析

AppSettingsRepository -> localStorage / cube-pulse.settings.v4
LocalSolveRepository  -> IndexedDB / cube-pulse / solve-records
BldLibraryRepository  -> IndexedDB / cube-pulse / bld-formulas + bld-mnemonics

bldEncoder
  -> 先生成稳定贴纸目标，再按当前 BLD 字母表生成推荐 code
bldProgressAnalyzer
  -> 按玩家动作与 CubeState 变化识别实际完成单元
createBldSolveRecord
  -> 把实际单元转换为稳定贴纸目标后写入记录，并可手动重分析旧记录
BldReplayCode / ReplayStepList
  -> 使用当前字母表把稳定贴纸目标映射回玩家字母
```

0.1.2 必须保留以下现有语义：

- 玩家动作和真实 `CubeState` 变化继续决定 BLD 阶段；公式库和推荐 code 都不得参与阶段判定。
- 历史 BLD 记录继续只保存稳定贴纸目标，不能把新的公式、交换子或联想词写入 solve record。
- 修改字母编码后，历史记录与公式库都在渲染时使用新字母；稳定目标本身不改变。
- 不修改 Web Bluetooth、Moyu 协议、加密、同步、设备时钟或动作映射。
- 不改变 CFOP Cross/XCross、Web Bluetooth 或 Moyu 协议；本版只修正 CFOP 新局坐标重置和 BLD 分段识别。

## 3. 明确不做

- 不实现 `memoryLevel` 的升级、复习、排序、筛选或统计。
- 不增加删除、批量编辑、标签、备注、评分、多套公式、云同步或账号功能。
- 不做模糊搜索；0.1.2 只按完整 code 精确查询。
- 不给奇偶单元或不足两个字母的尾项匹配公式。
- 不在 `ReplayStepList`、打乱文本、历史列表或其他普通文本上增加悬停；本版只处理 `BldRecommendedCode` 与 `BldReplayCode` 中的 code 文本。
- 不尝试把任意魔方公式求解为“最优交换子”。公式转交换子只识别标准交换子及带 setup 的交换子结构，具体规则见第 7 节。
- 不自动批量重写或迁移已有 solve record；玩家仅可在复盘页手动重新分析并覆盖保存当前 BLD 记录。

## 4. 顶部入口与窗口交互

### 4.1 按钮顺序

当前 `Reset` 使用 `margin-left: auto` 把右侧操作区推到最右。复用这个布局，顺序调整为：

```text
方法 / 输入 / 蓝牙 / Manual（可选）       Reset  公式库  联想词库  设置
```

- “公式库”“联想词库”使用现有 `.toolbar-button` 样式。
- 打开任一资料库窗口时调用 `controller.setInputSuspended(true)`，防止键盘转动魔方。
- 关闭窗口后恢复输入；任意时刻只打开 Manual、设置、公式库、联想词库中的一个窗口。
- 打开或关闭资料库不 Reset 当前局，也不改变当前打乱。

### 4.2 公式库窗口

使用原生 `<dialog>` 创建宽屏、可滚动的大窗口，包含：

1. 顶部：标题、“导入”、“导出”、关闭按钮。
2. “新增公式”表单：类型、编码、公式、交换子、确认新增。
3. “查询公式”区域：棱/角 `select`、编码输入、查询按钮。
4. 查询结果：显示当前玩家编码、公式、交换子和“编辑”按钮。
5. 编辑态复用新增时的字段与验证规则；保存时允许修改类型、编码、公式和交换子。

从 code 悬停提示点击“新增公式”进入窗口时，直接打开“新增公式”表单，预选该 token 的棱/角类型并填好当前显示的二字母 code；公式输入框获得焦点，玩家不需要再次查询或输入 code。

字段规则：

- 类型只能是“棱”或“角”。
- 编码统一去除空白并转为大写，必须恰好是两个当前编码字母。
- 两个字母必须都能在所选类型的当前可编辑字母表中唯一反查到贴纸位置；缓冲块自身贴纸不能作为目标。
- 编码顺序有意义：`AB` 与 `BA` 是两个不同查询键。
- 公式和交换子至少填写一个；两个输入都为空时不能确认。
- 同一“类型 + 当前缓冲块 + 有序稳定目标”只能保存一条公式；新增重复项提示“该编码已有公式”，由玩家进入查询后编辑。
- 编辑编码后如果撞到另一条已有记录，拒绝保存且不覆盖该记录。
- 错误显示在当前表单中，不关闭窗口，也不清空玩家输入。

界面永远显示玩家字母，不显示 `UR`、`UL`、`UFR` 等稳定贴纸位置。稳定位置只存在于持久化、查找与导出数据中。

### 4.3 联想词库窗口

布局与公式库一致，但字段缩减为：

- 新增：`code`、`word`、确认新增。
- 查询：`code`、查询按钮。
- 结果：`code`、`word`、编辑按钮。

规则：

- `code` 去除空白并转为大写，必须是两个 ASCII 大写字母。
- `word` 去除首尾空白后必须非空，内部空格和中文原样保留。
- code 是字面键，不区分棱角，也不反查稳定贴纸位置。
- 同一 code 只能有一个 word；新增重复项提示进入编辑，编辑撞到另一 code 时拒绝覆盖。
- 修改 BLD 字母表、缓冲块或朝向时，联想词记录不重命名、不迁移；例如保存的 `AB -> 苹果` 始终还是 `AB -> 苹果`。

从 code 悬停提示点击“新增联想词”进入窗口时，直接打开新增表单并填好当前显示的二字母 code；word 输入框获得焦点。

## 5. 数据结构

### 5.1 公式记录

建议的数据合同：

```ts
type FormulaType = "edge" | "corner";

interface FormulaEntryV1 {
  version: 1;
  type: FormulaType;
  buffer: EdgeBufferSticker | CornerBufferSticker;
  hardCode:
    | readonly [EdgeBufferSticker, EdgeBufferSticker]
    | readonly [CornerBufferSticker, CornerBufferSticker];
  algorithm: string;
  commutator: string;
  memoryLevel: number;
}
```

语义：

- `buffer` 是新增或编辑时的当前同类型缓冲贴纸，是公式查找所需的隐式上下文，不在窗口中单独显示。
- `hardCode` 是有序稳定贴纸目标。玩家输入 `AB` 后，根据当前字母表反查得到类似 `UR, UL` 的值。
- `algorithm` 保存规范化后的展开公式。
- `commutator` 保存规范化后的交换子写法，例如 `[R U R', D]` 或 `[U: [R, D]]`。
- `memoryLevel` 为非负整数，新增时固定为 `0`；0.1.2 的 UI 不展示也不修改它。

公式查询键为：

```text
type | buffer | hardCode[0] | hardCode[1]
```

因此：

- 只修改字母表时，查询键不变，界面显示随当前字母表改变。
- 修改缓冲块后，旧缓冲块下的公式仍保存在库中，但不会错误匹配到新缓冲块；切回原缓冲块后可再次查询。
- 导出的备份必须带 `buffer` 和 `hardCode`，否则无法跨字母表还原同一公式语义。

### 5.2 联想词记录

```ts
interface MnemonicEntryV1 {
  version: 1;
  code: string;
  word: string;
  memoryLevel: number;
}
```

- `code` 是规范化后的两个字母，也是唯一查询键。
- `memoryLevel` 同样从 `0` 开始，只占位。

不增加 `createdAt`、`updatedAt`、标签或内部 UUID；IndexedDB 使用库的自然查询键作为 out-of-line key，避免保存无用途字段。

## 6. IndexedDB 与 JSON 导入导出

### 6.1 数据库存储

沿用现有 `cube-pulse` 数据库，把版本从 1 升到 2：

```text
cube-pulse v2
  solve-records       现有记录，原样保留
  bld-formulas        FormulaEntryV1
  bld-mnemonics       MnemonicEntryV1
```

- 抽出一个最小的数据库打开/升级入口，供 `LocalSolveRepository` 与新的 `BldLibraryRepository` 共用，避免不同 repository 用不同版本打开同一数据库导致 `VersionError`。
- 升级事务只在 object store 不存在时创建它；不读取、不清空、不重写 `solve-records`。
- IndexedDB 直接保存可 structured-clone 的 JSON 兼容对象，不额外保存一层 JSON 字符串。
- 公式编辑如果改变查询键，在同一 `readwrite` 事务中检查冲突、删除旧键并写入新键。
- 资料库读取失败不阻止魔方主界面启动；窗口显示错误，悬停提示退化为不显示资料。

### 6.2 导出格式

两个窗口各自只导出自己的库：

```json
{
  "schema": "kyubey.bld-formulas",
  "version": 1,
  "items": []
}
```

```json
{
  "schema": "kyubey.bld-mnemonics",
  "version": 1,
  "items": []
}
```

- 文件名包含库名与导出日期。
- 使用浏览器 `Blob`、`URL.createObjectURL` 与临时 `<a download>`，不新增依赖。
- 导出项包含 `memoryLevel`；公式导出项包含稳定 `buffer`/`hardCode`，不导出当前字母显示快照。

### 6.3 导入规则

- 使用隐藏的 `<input type="file" accept="application/json,.json">`。
- 先解析并完整验证 schema、version、每个字段、唯一键、公式语法、公式/交换子等价性与 `memoryLevel`；任意一项无效则整份文件拒绝，不产生部分写入。
- 验证成功后提示新增数与同键替换数；玩家确认后在一个事务中合并导入。
- 同键导入项替换本地项，其他本地项保留；不提供“导入即清空”模式。
- 导入公式按其保存的稳定 `buffer`/`hardCode` 校验，不使用导入机器当前字母表重解释。
- 成功后刷新当前查询结果与悬停查找表，并显示导入数量。

## 7. 公式、交换子与等价验证

复用已安装的 `cubing`，不增加公式解析依赖。

### 7.1 统一解析与规范化

- 使用 `Alg.fromString()` 解析玩家输入。
- “公式”输入接受展开的 3x3 动作序列。
- “交换子”输入接受 `cubing/alg` 的括号语法，包括 `[A, B]` 与 `[S: [A, B]]`。
- 保存前统一规范空白与动作写法；空算法、注释、暂停以及无法作用于 3x3 的动作报错。
- 对用户可展开的动作数量设置上限，先检查重复次数与预计叶子动作数，再调用 `expand()`，避免 `(R U)10000000` 一类输入冻结页面。

### 7.2 只输入交换子

```text
交换子文本
  -> Alg.fromString
  -> 确认语法树中存在交换子节点
  -> 有界 expand
  -> 生成并规范化 algorithm
  -> 保存两种表示
```

### 7.3 只输入公式

对规范化后的动作序列识别：

```text
[A, B]       = A B A' B'
[S: [A, B]]  = S A B A' B' S'
```

- 枚举有界的 `S/A/B` 分段，使用动作序列及其逆序列验证结构。
- 多个分解都成立时，固定选择 setup 最短、总文本最短的结果，保证重复保存得到相同交换子文本。
- 无法识别上述结构时提示“无法从公式识别受支持的交换子”，不保存伪造的交换子文本。
- 0.1.2 不搜索任意等价交换子的最短解；玩家可以改为直接填写交换子。

### 7.4 两个输入都存在

- 分别解析公式与交换子，把交换子有界展开。
- 不用字符串相等或单纯动作消去判断等价。
- 把两者分别作用到同一个 solved 3x3，比较全部 orbit 的 permutation 与 orientation；完整状态一致才算等价。
- 不等价时显示“公式与交换子不等价”，保留两个输入供玩家修改。

### 7.5 公式与编码必须匹配

只判断两个文本彼此等价还不够，还要防止把正确公式保存到错误 code：

1. `bldEncoder` 先得到不依赖玩家字母的稳定贴纸目标，再映射成现有 `BldSolveCode` 字母显示。
2. 对公式的逆变换使用同一套稳定目标编码逻辑，因为玩家执行公式复原的状态等于该公式作用的逆状态。
3. 所选类型必须恰好得到两个有序目标，另一类型必须保持已复原。
4. 得到的目标必须等于表单反查出的 `hardCode`；否则提示“公式与所选编码不匹配”。

这条共享逻辑同时为推荐 code 提供稳定目标，不能另写一套与 BLD analyzer 语义不同的公式识别器。

## 8. 字母编码同步

推荐 code 当前只保留字母数组。为了让悬停公式在更换字母后仍稳定匹配，0.1.2 将 session 内的 `BldSolveCode` 扩充为同时包含：

```ts
interface BldSolveCodeV2 {
  version: 2;
  edgeTargets: EdgeBufferSticker[];
  cornerTargets: CornerBufferSticker[];
  edges: string[];
  corners: string[];
  display: { edges: string; corners: string };
}
```

生成顺序调整为：

```text
CubeState
  -> 稳定 edgeTargets / cornerTargets
  -> 按本局 BLD letters 映射 edges / corners
  -> 组成现有成对显示
```

- `BldSolveCode` 仍只存在当前 session，不新增到历史记录。
- `bldProgressAnalyzer` 继续使用当前字母数组识别玩家实际单元，行为不变。
- `createBldSolveRecord` 继续保存实际玩家/推导单元的稳定贴纸目标，行为不变。
- 保存新字母设置后，当前已有设置保存流程会 Reset 并生成新 session；推荐 code 与公式库窗口都使用新字母。
- `BldReplayCode` 已持有稳定目标，直接用当前字母格式化，不读取记录创建时的旧显示文本。

## 9. 悬停设置

应用设置升级到 V4；BLD method settings 仍保持 V2，因为新增项属于显示设置：

```ts
interface AppSettingsV4 {
  version: 4;
  display: {
    bldRecommendedCodeCloseTime: BldRecommendedCodeCloseTime;
    manualScrambleButton: boolean;
    bldCodeHover: {
      mnemonicEnabled: boolean;
      formulaEnabled: boolean;
      showAlgorithm: boolean;
      showCommutator: boolean;
    };
  };
  methods: AppSettingsV3["methods"];
}
```

默认值：

```text
联想词悬停显示       关闭
公式悬停显示         关闭
  显示公式           开启（父开关关闭时禁用）
  显示交换子         开启（父开关关闭时禁用）
```

- 当“公式悬停显示”开启时，“显示公式”和“显示交换子”至少开启一个，否则设置不能保存并给出提示。
- V1/V2/V3 设置迁移到 V4 时保留全部现有有效值，并补入上述默认值。
- 使用新的 `cube-pulse.settings.v4` key；旧 key 只读迁移，不主动删除。
- 设置窗口继续使用现有草稿事务：Cancel 不改变当前设置；Save 后才应用，并沿用当前设置保存后的 Reset 行为。

设置窗口 BLD 区域增加：

```text
悬停显示
  [ ] 联想词悬停显示
  [ ] 公式悬停显示
      [x] 显示公式
      [x] 显示交换子
```

## 10. Code 文本与悬停内容

新增一个小型 `BldCodeText`/`BldCodeToken` 展示组件，复用在：

- `BldRecommendedCode` 的棱编码与角编码。
- `BldReplayCode` 的玩家完成与 DNF 推导补全 code。

处理规则：

- 把 code 按相邻两个目标拆成独立 token；例如直接双翻 `AJ KL` 产生两个可悬停 token。
- 推荐 token 使用 `BldSolveCodeV2` 的稳定目标查公式。
- 回放 token 使用记录中已有的稳定目标查公式。
- 联想词始终用当前显示的两个字母查找，不使用稳定目标。
- parity、单字母尾项、`已复原` 和 `奇偶` 不触发查询。
- 原有玩家/推导颜色、状态文字、空状态和 pair 间空格保持不变。

提示内容按固定顺序组合：

```text
联想词：苹果
公式：R U R' ...
交换子：[R, U]
```

- 每个已开启的资料来源分别判断是否命中：联想词缺失时显示“新增联想词”，公式缺失时显示“新增公式”。
- 联想词与公式都缺失时，在同一个提示框中同时显示两个新增按钮；如果其中一个已有内容，则正常显示该内容，并为另一个缺失来源保留对应新增按钮。
- “显示公式”和“显示交换子”只是控制已有公式记录展示哪一行；只要“公式悬停显示”已开启且该 code 没有公式记录，就显示一个“新增公式”按钮。
- 如果只开启了联想词或公式悬停，只判断已开启的资料来源，不为关闭的来源显示新增按钮。
- 只有已开启的内容全部无匹配记录、同时也没有可用新增入口时才不渲染提示框；正常的完整二字母 token 至少会显示内容或一个新增按钮。
- 点击新增按钮先关闭当前提示，再打开对应资料库窗口；`SolvePage` 复用现有窗口互斥与 `controller.setInputSuspended(true)` 流程，不经过查询页。
- 快捷新增只传递当前显示 code；公式额外传递 token 已知的 `edge`/`corner` 类型。稳定 `hardCode` 仍由资料库表单按当前字母表反查并在确认时校验，不能由 tooltip 绕过验证。
- 如果 token 在当前缓冲块下不能唯一反查为两个有效目标，则不显示“新增公式”，但仍可按字面 code 显示“新增联想词”。
- 鼠标 hover 与键盘 focus 都能打开提示；token 可聚焦，并通过 `aria-describedby` 关联提示内容。
- 提示内按钮可用键盘聚焦和触发；鼠标从 token 移到提示框或按钮时不能提前关闭提示。
- 资料库在 `App` 启动后异步读入内存查找表，新增、编辑、导入成功后立即更新；悬停本身不发 IndexedDB 请求。

## 11. 建议源码落点

保持文件数量克制，建议：

```text
src/storage/localDatabase.ts
  cube-pulse v2 的统一打开与升级

src/bld/bldLibraryTypes.ts
  FormulaEntryV1 / MnemonicEntryV1 / key 与 normalize

src/bld/BldLibraryRepository.ts
  两个 store 的 CRUD、批量导入与 list

src/bld/bldAlgorithmNotation.ts
  解析、展开、交换子补全、等价与 hardCode 校验

src/bld/bldEncoder.ts
src/bld/bldTypes.ts
  稳定目标优先的编码结果与 BldSolveCodeV2

src/solve/FormulaLibraryDialog.tsx
src/solve/MnemonicLibraryDialog.tsx
src/solve/BldCodeText.tsx
  两个大窗口与共享 code token

src/solve/SolvePage.tsx
  两个入口、快捷新增预填状态、窗口互斥与输入暂停

src/settings/appSettings.ts
src/settings/SettingsDialog.tsx
  V4 设置与悬停开关

src/app/App.tsx
  repository 生命周期、资料加载和内存查找表

src/replay/BldReplayCode.tsx
src/replay/ReplayPage.tsx
  玩家复原 code 悬停数据

src/styles/global.css
  大窗口、表单、token 与 tooltip 样式
```

不为公式库和联想词库各复制一套 IndexedDB 打开逻辑；也不为两个窗口提前建立通用 CRUD 框架。只共享数据校验、repository 和 code token 这些确实有共同语义的部分。

## 12. 实现顺序

1. **数据库基座**：把 `cube-pulse` 升到 v2，统一打开逻辑，创建两个 store，并证明旧 solve record 保留。
2. **数据合同与 repository**：完成自然键、normalize、CRUD、原子改键和批量导入。
3. **稳定目标编码**：让推荐 `BldSolveCodeV2` 同时保留稳定目标与当前字母，保持 analyzer/record 语义不变。
4. **公式规则**：完成解析上限、交换子展开、公式分解、状态等价和 code 目标校验。
5. **两个资料库窗口**：实现新增、查询、编辑、导入、导出、错误与冲突提示。
6. **设置 V4**：加入悬停主开关和公式子开关，完成旧设置迁移。
7. **Code token**：接入推荐 code 与玩家复原 code，完成同步查找、空项快捷新增、hover/focus 与现有样式兼容。
8. **工具栏与状态协调**：把按钮放在 Reset 与设置之间，完成窗口互斥和输入暂停。
9. **阶段识别与生命周期修正**：补强 BLD completed 分段和手动重分析，CFOP 新打乱恢复默认视角与坐标映射，统一长时间格式。
10. **版本与文档**：升级 `package.json`/lockfile 到 0.1.2，更新 README、CHANGELOG 与 `docs/feature-flows.md`，并把 0.1.0–0.1.2 计划统一归档。
11. **最终验证**：单元测试、生产构建、diff 检查与浏览器交互验收。

## 13. 最小回归测试

### 13.1 数据库

- 从已有 `cube-pulse` v1 升到 v2 后，`solve-records` 数量与内容不变。
- 公式与联想词可从新的 repository 实例恢复。
- 同键新增被拒绝；编辑改键原子完成，冲突时旧项仍存在。
- 导入有一个坏项时整批不写入；确认合并后同键替换、其他项保留。

### 13.2 公式

- 交换子单输入可生成展开公式。
- 标准展开公式单输入可还原纯交换子和带 setup 交换子。
- 两个文本状态等价时通过，文字不同但状态相同也通过。
- 状态不等价、展开超限、非法动作、错误类型和 code 不匹配时拒绝。
- 棱公式不能改变角，角公式不能改变棱。

### 13.3 编码同步

- 在默认字母表下新增某条公式后，修改对应字母，再用新字母查询仍得到同一条公式。
- 公式窗口、推荐 code 和旧记录悬停都不显示 `UR/UL/UFR` 等 hardCode。
- 修改字母表不会修改 IndexedDB 中的 `hardCode`。
- 修改缓冲块后不误用旧缓冲公式，切回原缓冲块后可再次查询。
- 联想词 `AB` 在字母表变化前后仍只由显示文本 `AB` 命中。

### 13.4 设置与展示

- V3 设置迁移后所有悬停默认关闭，原 Manual、推荐 code 关闭时间和 BLD 字母设置保留。
- 父公式开关关闭时两个子开关禁用；父开关开启且子开关全关时不能保存。
- 三类内容按开关独立出现；缺少数据时不出现空 tooltip。
- 只缺联想词时显示“新增联想词”，只缺公式时显示“新增公式”，两者都缺时同时显示两个按钮。
- 从快捷按钮打开新增窗口后，code 已预填；公式还预选了正确棱/角类型，且不能绕过 hardCode 与公式校验。
- 已关闭的悬停来源不显示其新增按钮；当前缓冲块下无法反查的 token 不显示“新增公式”。
- 推荐 code 与玩家复原 code 都按二字母 token 显示；玩家/推导颜色与状态不变。
- token 与提示内按钮都支持 hover 和键盘 focus，移入提示框时不会闪退。
- 打开资料库暂停键盘输入，关闭恢复；当前局不 Reset。
- 顶部顺序固定为 `Reset -> 公式库 -> 联想词库 -> 设置`。

### 13.5 阶段识别、重分析与会话重置

- 多个同时翻角可作为一个实际角单元识别；cycle break 后剩余 code 改写时仍能按实际完成顺序恢复后续单元。
- completed 解法中的非推进偶发循环不会吞掉后续棱、角或奇偶阶段；无法可信拆分时保留诊断与推导信息。
- BLD 复盘可手动重新分析并保存；动作数一致时保留原时间戳，否则按总时长重建单调时间戳。
- CFOP 新打乱生成完成后恢复默认相机视角和 identity 面映射，不把上一局的动态 `M/S/E` 映射带入新局。
- 60 秒以上的主计时、历史成绩、阶段表和时间轴提示使用 `Xm YY.YYs` 格式。

## 14. 最终验收

- 可分别新增、精确查询和编辑至少一条棱公式、角公式和联想词。
- 公式只填展开公式或只填交换子都能补全另一个字段；两个字段不等价时明确拒绝。
- 公式内容与所选 code 不匹配时明确拒绝。
- 改动玩家字母表后，公式记录的界面 code 同步变化，仍可用新 code 查询和悬停；联想词原 code/word 不改变。
- 两个库刷新页面后仍存在，并能各自导出、导入有效 JSON。
- `memoryLevel` 在新增与导出数据中存在且初始为 `0`，界面没有学习功能。
- 推荐 code 和玩家复原 code 按设置显示正确的 word、公式与交换子；关闭开关后不显示。
- 悬停内容缺失时可用对应新增按钮直达预填表单；公式与联想词都缺失时同时显示两个按钮。
- 旧历史记录默认保持原样；仅点击“重新分析”时更新所选 BLD 记录。CFOP Cross/XCross、蓝牙连接与 Moyu 协议行为不变。
- `npm.cmd test`、`npm.cmd run build` 与 `git diff --check` 通过；浏览器手动验证两个大窗口、导入导出、字母切换、缓冲切换、悬停/focus 和刷新持久化。
