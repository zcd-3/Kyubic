# BLD 长度、叠加位与联想词读音（历史记录）

> 状态：已完成实施。原开发节点为 `0.1.5`。
>
> 规划基线：`main` 分支，提交 `d465a5e`（0.1.4，2026-09-03）。
>
> 本版本只调整 BLD code 长度选项、增加尚未接入算法的叠加位设置，并升级联想词首字读音资料与浏览界面。现有求解、玩家步骤识别、回放、FSRS、公式库、PWA 和 Web Bluetooth 行为保持不变。

## 1. 版本目标

0.1.5 包含三个功能组：

1. BLD code 理论最大长度固定为 13；前端改为“code 长度 ≤”与 1–13 选项，其中 13 表示不限制，受限生成失败后回退并持久化为 13。
2. BLD 设置新增棱叠加位与角叠加位，分别复用棱、角 buffer 的贴纸选项，并保证同一类的叠加位与 buffer 不属于同一个块。0.1.5 只保存和展示这两个设置，不把它们用于编码、生成或阶段识别。
3. 联想词记录新增可选的首字读音（基础拼音与 1–4 声）；新增记录必须填写，旧记录允许暂时缺失。浏览页保留 word 矩阵并新增首字读音矩阵，读音以带声调符号的拼音显示。

## 2. 当前源码基线

### 2.1 code 长度

- `BldCodeLengthLimit` 当前使用 `0` 表示不限制，`1`–`13` 表示具体上限；默认偏好、会话初始值和失败回退值也都是 `0`。
- `SolvePage.tsx` 当前显示“code 长度”，选项文案为“不限制 / 不超过 1 ... 不超过 13”。
- `getBldCodeLength` 按 `ceil(棱 target 数 / 2) + ceil(角 target 数 / 2)` 计算，理论上限为 13。
- worker 当前对所有大于 0 的值走受约束状态构造，对 0 走普通随机打乱；controller 在受限生成失败时改回 0 并重试。

### 2.2 BLD 设置

- 当前应用设置为 `AppSettingsV5`，其中 BLD 子结构为 `BldSettingsV2`，只含棱/角 buffer、固定朝向和字母表。
- 设置窗口已经使用 `EDGE_BUFFER_STICKERS` 与 `CORNER_BUFFER_STICKERS` 渲染两个 buffer select，并采用草稿式保存：取消不应用，只有保存后才更新设置并重置会话。
- 当前角贴纸枚举没有 `UBR`；用户所指的该角位在项目坐标中规范写作 `URB`，同一块的另外两个朝向是 `RBU` 与 `BUR`。0.1.5 使用 `URB` 作为角叠加位的内部值和 select 显示值，不新增 `UBR` 别名。

### 2.3 联想词库

- 当前 `MnemonicEntryV1` 只有 `version / code / word`，IndexedDB 的 `bld-mnemonics` store 以二字母 code 为 key；应用启动时一次读入内存。
- 资料新增、编辑、即时查询、JSON 导入导出和浏览批量替换都经过 `normalizeMnemonicEntry` 与 `BldLibraryRepository`。
- 当前联想词浏览使用玩家棱编码形成 22×22 矩阵，排除对角组合；矩阵按 `column + row` 组成 code，即第一个字母为列、第二个字母为行。
- 推荐 code、实际 code 与回放的悬停内容由 `BldCodeText.tsx` 从内存查找，只显示 `word`；FSRS 联想词卡键只使用 `mnemonic:${code}`。

## 3. code 长度语义

### 3.1 类型、默认值与界面

- `BldCodeLengthLimit` 改为只允许 `1`–`13`，删除当前运行时的 `0` sentinel。
- `13` 是新的“不限制”值。因为 13 已覆盖所有合法 BLD code，结果集合与无上限一致；生成实现也应把 13 送入现有普通随机路径，避免为无约束情况构造受约束状态。
- 新装默认值、`SolveSession` 初始值、`BldScrambleClient` 默认参数和 `SolvePreferenceRepository` 默认值统一为 13。
- 前端标签改为 `code 长度 ≤`；select 按数字顺序显示 1–12 与 `13（不限制）`，不再出现 0 或单独的“不限制”选项。

### 3.2 旧偏好兼容与失败回退

- 保持现有 solve-preferences 存储可读；归一化时把旧值 `0` 映射为 13，不需要新建 localStorage key。
- worker 只在上限为 1–12 时走受约束生成，13 走普通随机生成。
- controller 只在当前值小于 13 且 BLD 生成失败时执行一次回退：先把会话值改为 13，通过现有事件把 13 写回偏好，再以 13 重试。
- 13 下再次失败时进入现有错误状态并显示“重试”，不得再次递归回退。
- code 计数公式和 13 的理论上限不改，不影响推荐评分、BLD 玩家步骤或历史记录。

## 4. 棱角叠加位设置

### 4.1 数据结构与迁移

- BLD 设置升级为下一 schema 版本，并新增：

  ```ts
  edgeFloatingPosition: EdgeBufferSticker;
  cornerFloatingPosition: CornerBufferSticker;
  ```

- 全新默认设置和旧设置缺失字段时都直接补棱 `UB`、角 `URB`；默认 buffer 仍为棱 `UF`、角 `UFR`。
- 应用设置版本与存储 key 随之升级，并继续读取全部旧版本。按本期范围，不为“旧设置中的 buffer 恰好是 `UB` / `URB`”增加特殊迁移分支。
- 新 schema 的归一化继续验证两个字段属于对应贴纸枚举；设置界面负责互斥检查，不能保存新产生的冲突组合。

### 4.2 设置交互

- 在棱缓冲块后增加“棱叠加位”，在角缓冲块后增加“角叠加位”；选项分别与对应 buffer select 使用同一组常量和显示值。
- “相同”按物理块而不是字符串判断：例如 `UB` 与 `BU` 冲突，`URB`、`RBU`、`BUR` 彼此冲突。
- 任一 buffer 或叠加位改动后立即重新校验。允许对话框草稿短暂处于冲突状态，显示明确错误并禁用保存，方便玩家按任意顺序调整两个 select；不自动改动另一项。
- `changed`、保存 payload、取消行为和无改动时禁用保存继续沿用当前设置窗口语义。

### 4.3 明确不接线

0.1.5 中 `edgeFloatingPosition` 与 `cornerFloatingPosition` 只进入设置类型、归一化、持久化和 UI。以下路径不得读取它们：

- `encodeBldState` 与所有推荐 code 生成；
- `createConstrainedBldState` 与普通/筛选打乱；
- `analyzeBldProgress`、DNF 推导、记录创建与重新分析；
- 公式 key、公式查询、联想词 key、回放显示与 FSRS 推荐。

## 5. 联想词首字读音 schema

### 5.1 当前记录形态

联想词内容 schema 升级为 V2，应用内统一使用归一化后的 V2 记录：

```ts
interface MnemonicEntryV2 {
  version: 2;
  code: string;
  word: string;
  initialPronunciation?: {
    pinyin: string;
    tone: 1 | 2 | 3 | 4;
  };
}
```

- `pinyin` 保存无声调、小写的基础拼音，只允许英文字母；输入 `v` 作为 `ü` 的键盘写法。
- `tone` 只允许 1–4，不增加轻声/第 5 声。
- 不根据 `word` 自动推断或校验读音，不引入拼音词典或第三方依赖。
- IndexedDB store 和自然 key 仍是 `bld-mnemonics` / `code`，无需提高数据库版本；内容变形由读取时归一化完成。

### 5.2 兼容与导入导出

- `normalizeMnemonicEntry` 接受旧 V1、旧 `kyubey` JSON 以及新 V2。V1 归一化为缺少 `initialPronunciation` 的 V2，不能凭 word 猜读音。
- V2 中读音要么完整合法，要么整个字段缺失；只有 pinyin 或只有 tone 的半条数据视为无效。
- 新增联想词必须同时填写 word、纯字母 pinyin 和 1–4 声。编辑由旧版本迁移来的记录时允许继续缺少读音，以保证旧资料可读可保存；一旦填写读音，就必须完整合法。
- 导出改为 V2；旧记录可在 V2 导出中省略 `initialPronunciation`。导入继续按 code 替换，不改变 review card。
- FSRS 联想词卡 ID 仍只由 code 决定。补充或修改读音不会清空熟悉度、创建新卡或改变推荐权重。

### 5.3 拼音显示 helper

- 增加一个小型纯函数，把基础拼音和 tone 转为带调拼音，例如 `ping + 2 -> píng`、`lv + 4 -> lǜ`。
- 声调位置按普通拼音规则处理：优先 `a`、其次 `e`，`ou` 标在 `o`，其余标在最后一个元音；`v` 先按 `ü` 参与定位和输出。
- 存储与输入框始终保留基础拼音和数值声调；查询结果、浏览预览等面向玩家的读音统一调用该 helper，不在各组件重复拼接或保存带调字符串。

## 6. 联想词管理与浏览界面

### 6.1 新增、编辑和查询

- 管理表单在 word 后增加“首字拼音”文本框与“声调”select。文本框输入纯字母，select 提供 1–4，并保留空占位以表示旧记录尚未填写。
- 新增时缺任一读音字段则阻止提交并显示字段错误；编辑旧记录时两项都空可以保存，两项只填一项仍报错。
- 查询结果在 word 下显示格式化后的首字读音；旧记录显示“未填写”。点击编辑时把基础拼音和声调分别带回表单。
- 修改 code、word 或读音仍通过现有单条原子保存和冲突检查；即时查询与导入/保存反馈继续分离。

### 6.2 两张 22×22 表

- 浏览页显示两个有标题的矩阵：“联想词”与“首字读音”。两者使用同一份 22 个当前棱字母和同一 code 顺序，对角格同时无效。
- code 固定为 `column + row`：第一个编码字母是列，第二个是行。例如 A 行、C 列对应 `CA`。
- word 表保留现有文本输入。首字读音表每格提供基础拼音输入、1–4 声 select，并在同格显示带调预览；缺读音的旧记录显示为空。
- 两张表共用一个记录草稿与进入浏览时的快照。保存前逐 code 组合 word 与读音，沿用一次 `replaceMnemonics` 事务完成新增、修改和删除，任何无效项使整批保存失败。
- 空 word 表示删除整条记录并一并删除读音；有读音但没有 word 无效。浏览页新填的 word 必须配完整读音；进入浏览前已经存在但缺读音的旧记录可以保持为空。
- dirty 判断覆盖 word、pinyin 和 tone；保存成功后同时刷新两张表的快照以及 `App.tsx` 的内存 entries。返回/关闭时继续对未保存修改进行一次确认。

### 6.3 尺寸与可访问性

- 联想词浏览 modal 扩大到接近可用视口，但继续保留边界、标题栏、返回、保存和关闭入口；不改变公式库 modal。
- 两张矩阵纵向排列并各自保留双向滚动容器与 sticky 行列头，避免把 22 列强行压缩。首字读音格可比 word 格稍宽，以容纳输入、select 和带调预览。
- 所有输入和 select 提供包含 code 的无障碍名称，例如 `AB 首字拼音`、`AB 声调`；格式化预览不重复朗读编辑控件已经表达的值。
- 不新增分页、虚拟表格、独立路由、自动拼音识别或新的 UI 依赖。

## 7. 建议源码落点

| 文件 | 计划改动 |
| --- | --- |
| `src/bld/bldTypes.ts` | 让 13 成为不限制值；增加下一版 BLD 设置的叠加位字段与类型 |
| `src/solve/SolvePreferenceRepository.ts` | 默认值改为 13，并把旧持久值 0 迁移为 13 |
| `src/types/session.ts`、`src/session/SolveSession.ts` | 会话默认 code 长度改为 13 |
| `src/bld/bldScrambleClient.ts`、`src/bld/bldScrambleWorker.ts` | 仅 1–12 走受约束路径，13 走普通随机路径 |
| `src/session/solveSessionController.ts`、`src/app/App.tsx` | 受限生成失败后改为 13、持久化并只重试一次 |
| `src/solve/SolvePage.tsx` | “code 长度 ≤”与 1–13 select 文案 |
| `src/settings/appSettings.ts`、`src/settings/appSettingsRepository.ts` | 设置 schema 升级、叠加位默认值、旧设置补默认值和数据边界校验 |
| `src/settings/SettingsDialog.tsx` | 两个叠加位 select、即时同块冲突提示、dirty/save 接线 |
| `src/bld/bldLibraryTypes.ts` | `MnemonicEntryV2`、V1/V2 兼容归一化、拼音/声调校验与格式化 helper |
| `src/bld/BldLibraryRepository.ts` | 使用归一化后的 V2 记录，保持原 store、key 与事务语义 |
| `src/solve/MnemonicLibraryDialog.tsx` | 新增/编辑/查询读音字段，以及两张共享草稿的浏览矩阵 |
| `src/solve/LibraryBrowseTable.tsx` | 固化 column + row 语义；只增加两表布局确实需要的最小共用能力 |
| `src/styles/global.css` | 更大的联想词浏览 modal、双表布局和读音格样式 |
| `src/solve/BldCodeText.tsx` | 原则上不改；若类型重命名要求机械调整，也必须继续只渲染 word |

不升级 IndexedDB，不新增拼音库，也不为两个新设置建立尚未使用的算法接口。

## 8. 实施顺序

1. **code 长度 sentinel**：先统一类型、默认值、旧偏好迁移、worker 分支与 controller 回退，再改 select 文案。
2. **设置 schema**：增加叠加位、设置版本迁移和同块校验，随后接入事务式设置 UI；确认编码与分析调用链没有读取新字段。
3. **联想词 schema**：完成 V1 -> V2 归一化、JSON 兼容与带调拼音纯函数，再让 repository 和 App 内存统一使用 V2。
4. **单条管理 UI**：接入拼音/声调新增、旧记录编辑和查询显示。
5. **浏览 UI**：扩展共享草稿为 word + pronunciation，渲染两张列字母优先的矩阵并保持原子替换。
6. **文档与版本**：当时的流程要求实现完成后更新 `docs/feature-flows.md`、README、CHANGELOG 和包版本，并将本计划归档；这项按版本维护计划的方式现已停止使用。

## 9. 最小回归集

### 9.1 code 长度

- 默认及 UI 只出现 1–13，13 显示为不限制；旧偏好 0 加载为 13。
- 1 与 12 走受约束生成，13 走普通随机生成；长度计算上限仍为 13。
- 受限失败后状态和偏好都变为 13，下一次调用使用 13；13 再失败不会循环。

### 9.2 叠加位

- 新装和旧字段缺失时默认棱 `UB`、角 `URB`，与项目默认 buffer 不冲突。
- `UB`/`BU` 和 `URB`/`RBU`/`BUR` 被识别为同块；冲突草稿即时提示且无法保存，取消不改变当前会话。
- 保存合法叠加位后可重新加载，但生成 code、分析玩家步骤和公式/联想词匹配结果与保存前一致。

### 9.3 联想词

- V1 记录和旧 Kyubey/Kyubic V1 JSON 可读，归一化后读音缺失；V2 完整读音可保存、重载、导入和导出。
- 新增缺 pinyin 或 tone 时失败；只允许纯字母和 1–4 声；`ping/2` 与 `lv/4` 分别显示 `píng` 与 `lǜ`。
- 编辑旧无读音记录仍可保存；补充读音不改变其 `mnemonic:${code}` review card。
- 两张表使用同一批 22 个字母，A 行 C 列是 `CA`、C 行 A 列是 `AC`，对角格不可编辑。
- 浏览批量保存可同时新增/修改/删除 word 与读音；无效任一格时整批不落库，成功后查询和浏览立即刷新。
- 推荐 code、实际 code 与回放悬停仍只显示 `word`，不出现首字读音。

## 10. 完成验证

实现阶段至少运行：

```powershell
npm.cmd test
npm.cmd run build
git diff --check
```

并在桌面横屏 Chrome / Edge 实际检查：

1. code 长度 select 的显示顺序、13 的不限制语义和失败回退后的选中值；
2. 四个 buffer/叠加位 select 的即时冲突提示、保存与取消；
3. 旧联想词资料加载、新增读音、带调显示、双表滚动与原子保存；
4. 推荐 code、实际复原 code 和回放 code 悬停仍只显示 word；
5. PWA 离线冷启动、手动更新和 Web Bluetooth 手动连接没有回归。
