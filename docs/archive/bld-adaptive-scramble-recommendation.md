# BLD 自适应打乱推荐（历史记录）

> 状态：MVP 已完成，2026-09-10 从当前路线图归档；尚未形成正式 release。
>
> 本文保留实现期间确定的产品语义、数据模型、参数、验收清单、可选后续项和架构风险。
> 当前运行时事实仍以源码和 [`../feature-flows.md`](../feature-flows.md) 为准。

本节所有内容都只属于 BLD 模式。数据模型、模式开关、反馈 UI、持久化、session 生命周期和
Worker 推荐逻辑均以 `method === "bld"` 为生效边界；不修改 CFOP 的打乱生成、设置、
solve 记录、结束流程或任何 Cross/F2L/OLL/PLL 分析。

目标不是预测最佳复习日期，而是在继续生成正常、完整 BLD 打乱的前提下，让较弱的联想词和
公式更容易出现，同时避免连续轰炸同几张卡。MVP 用可解释的聚合熟悉度取代当前 FSRS
逐卡评分流程，不引入新依赖。

## 当前代码现状

- `BldSolveCode` 已同时保存棱角字母和有序稳定贴纸 targets；`encodeBldState` 在普通、
  受限和手动 BLD 打乱上都能生成它，因此候选打乱已具备解析 Knowledge Cards 的基础。
- 公式以 `type + buffer + ordered hardCode` 为稳定 key；联想词以二字母 code 为 key。
  公式身份不随字母表变化，联想词继续保持现有的字面 code 语义。
- `bldMemory.ts` 保存简单 familiarity、曝光和异常计数；旧 FSRS store、参数、`showRating`
  配置和四档 feedback handler 均已移除。悬浮窗只保留资料、新增入口和可选熟悉度。
- `createBldRecommendationSnapshot → SolveSessionController → BldScrambleClient →
  bldScrambleWorker` 已打通可序列化卡状态、资料 key 与最近 5 局卡片 ID。Adaptive 生成
  64 个合法候选，按去重卡片的平均 needScore 排序后只在 Top 10 内加权随机。
- 缺失联想词和缺失公式都会生成未填写的新卡；新卡、久未出现奖励和最近重复惩罚已统一在
  纯 `bldMemory` 评分函数中计算。
- `BldRecordSnapshot` 保存设置、玩家真实状态推导的 `progress.units`、打乱采用时冻结的
  `trainingCards` 与一次性 `knowledgeFeedback`，仍不保存或使用推荐 `solveCode` 代替实际步骤。
- `finishSolve` 创建记录后立刻 `reset()` 并生成下一把。反馈结算保留这一连续流程，
  明确接受本局反馈延迟一轮生效：第 `n` 把的评分不重算第 `n+1` 把，从第 `n+2` 把起参与推荐。
- 最新 BLD 复盘提供 completed / DNF 本局反馈，卡状态和 record 采用幂等的两步持久化；
  推荐快照从最近 5 条持久化 BLD solve 的 `trainingCards` 直接构造，没有增加数据库框架或
  容易漂移的独立历史集合。

## MVP 已确定的产品语义

- BLD 打乱模式分为 `Random` 和 `Adaptive`。`Random` 继续传空推荐上下文、只生成一个
  合法候选，保持现有 BLD 随机路径；两种 BLD 模式下真正完成或 DNF 的 solve 都积累卡片数据。
- BLD 的下一把生成与本局评分解耦。第 `n` 把 completed 或 DNF 后立即基于当时已有的
  recommendation snapshot 生成第 `n+1` 把，不等待评分、不取消也不重新生成已经选定的打乱。
  玩家随后提交的第 `n` 把评分在后台结算，从第 `n+2` 把的推荐开始生效；迟一轮是 MVP 的既定语义。
- 一把打乱的“训练卡集合”由打乱被采用当时的 `BldSolveCode`、BLD 设置及公式库状态解析并
  快照。之后修改字母表、buffer、叠加位或公式库，不重算历史卡集合。
- 训练卡快照只服务于 BLD 推荐和反馈，不参与阶段识别。玩家步骤、DNF 可信边界和回放 code
  仍以实际动作造成的 `CubeState` 转换与 `progress.units` 为真相源。
- 每个完整二字母单元产生一张联想词卡；公式卡先经过叠加位过渡解析。同一 card ID 在一把
  中出现多次仍只计一次曝光，在候选平均分中也只占一次。
- 奇偶校验剩下的单字母与 `parity` 单元暂不生成 Knowledge Card：现有公式库没有 parity
  类型或稳定公式 ID，BLD MVP 不另造资料模型。
- 只有完成或 DNF 的 BLD solve 才增加 `exposureCount` 和 `lastSeenAt`；只看过后点击
  `Next` 跳过的打乱不算曝光。
- completed：未标记问题的卡获得一次弱正反馈；“有点卡”和“忘了 / 不会”分别获得中等和
  强负反馈。同一张卡在同一 solve 中只结算一次，不先加分再另行扣分。
- DNF：所有本局卡仍记录一次曝光，但未明确标记的卡不改变 familiarity；“其他 / 不确定”
  不降低任何卡。只有玩家明确选择的联想词或公式卡获得负反馈。

## MVP 数据模型

沿用现有 `formula` / `mnemonic` 命名和 card ID，避免只为改名成 algorithm / memo 而迁移
公式库、联想词库与所有调用方：

    interface BldKnowledgeCardV1 {
      version: 1;
      id: string; // itemType + ":" + itemKey
      itemType: "formula" | "mnemonic";
      itemKey: string;
      familiarity: number; // 0..1
      exposureCount: number;
      issueCount: number;
      lastSeenAt: number | null; // epoch ms
      lastIssueAt: number | null; // epoch ms
    }

- 联想词 ID 继续使用 `mnemonic:YA`。即使 `YA` 未填写联想词，它仍是初始
  `familiarity = 0` 的卡。
- 公式 ID 继续使用 `formula:` 加 `formulaKey`，例如
  `formula:corner|UFR|UBL|DRF`。公式内容是否存在与 Knowledge Card 状态分离；
  未填写公式也从 `0` 熟悉度开始参与推荐。
- 新版 BLD solve 快照增加当时已解析、已去重的 `trainingCards` 和可空
  `knowledgeFeedback`。后者保存结算时间和玩家明确标记的 card ID / 程度，防止重复结算。
- 最近重复惩罚读取最近 5 条带 `trainingCards` 的持久化 BLD solve，不另存一份容易漂移的
  recommendation history。MVP 不新增完整 feedback event log。
- 旧 FSRS 记忆数据完全不继承：不转换熟悉度，不沿用 stability、difficulty、
  due、reps、lapses 或任何旧评分时间。数据库升级直接删除旧 `bld-review-cards`
  store；公式、联想词与 solve 记录原样保留。
- 新 Knowledge Card 不读取任何旧卡数值，首次真实 BLD solve 时统一从
  `familiarity = 0`、`exposureCount = 0`、`issueCount = 0`、两个时间为 `null` 开始。

## MVP 参数与评分基线

可调数字集中在一个纯配置常量，不放入设置 UI。首版采用以下明确基线，再根据实测调整：

    const BLD_ADAPTIVE_MVP = {
      candidateCount: 64,
      topK: 10,
      recentSolveCount: 5,
      feedback: {
        normal: { alpha: 0.05, target: 1 },
        hesitated: { alpha: 0.25, target: 0 },
        forgotten: { alpha: 0.5, target: 0 },
      },
      newCardBonus: { under1Exposure: 0.15, under3Exposures: 0.05 },
      timeBonus: { after1Day: 0.03, after7Days: 0.08, after30Days: 0.15 },
      repeatPenalty: { previousSolve: 0.2, eachOtherRecentSolve: 0.05 },
      weightedRandomMultiplier: 4,
    } as const;

- familiarity 使用 `next = old * (1 - alpha) + target * alpha` 平滑更新并 clamp 到
  `0..1`。正常缓慢上升，“有点卡”中等下降，“忘了 / 不会”明显下降；参数是 MVP 基线，
  不宣称理论最优。
- 单卡需求分为
  `1 - familiarity + newCardBonus + timeSinceLastSeenBonus - recentRepeatPenalty`，
  最终 clamp 到 `0..1.5`。`lastSeenAt = null` 时只取新卡奖励，不再叠加 30 天奖励。
- 上一条 BLD solve 出现该卡减 `0.2`；更早的最近 4 条中每出现一次再减 `0.05`。惩罚只降低
  概率，不永久排除卡片。
- 候选分数为其全部去重联想词卡与公式卡 needScore 的算术平均，不用总和，避免较长 code
  天然占优。
- 64 个合法候选按分数排序后保留 Top 10，再以 `1 + 4 * score` 加权随机。全部同分或均为
  `0` 时仍保持随机，不固定返回最高分候选。

## MVP 实施清单（按依赖顺序）

1. [x] **固定 BLD Random 基线和现有稳定 ID。**
   - 涉及：`bldLibraryTypes.ts`、`bldEncoder.ts`、`bldRecommendation.test.ts`、
     `bldScrambleWorker.ts`。
   - 为 `formulaKey`、联想词字面 code、棱角完整 pair、BLD 筛选和 code 长度限制补回归。
   - 完成标准：BLD `Random` 仍只生成一个候选，相同随机源下的筛选、长度回退和合法性不变；
     CFOP 生成器没有任何代码改动。

2. [x] **用简单 BLD Knowledge Card 取代 FSRS 状态。**
   - 涉及：`bldMemory.ts`、`BldLibraryRepository.ts`、`localDatabase.ts`、
     `appSettings.ts`、`package.json`。
   - 将 normalize、默认新卡、EMA feedback、needScore 和批量去重更新收敛到纯 BLD
     knowledge 模块；仓库层只负责 IndexedDB。
   - 保留 formula/mnemonic 内容 store 和 solve records；新增 knowledge-card store，在升级事务中
     删除 `bld-review-cards`，移除 `ts-fsrs`、FSRS 参数和四档 review 类型。
   - 保留“是否显示熟悉度”，数值改为 `familiarity * 100%`。
   - 完成标准：新卡为 `0`；即使升级前存在高熟悉度、多次评分的 FSRS 卡，升级后
     也不能影响新卡或 needScore；三种反馈、计数/时间和异常数据归一化均有回归；
     非 BLD 页面和数据类型不引用 Knowledge Card。

3. [x] **建立唯一的 BLD code → Knowledge Cards 解析层。**
   - 输入：`BldSolveCode`、当局 `BldSettings`、当时已填写公式 key 与联想词 code 集合。
   - 输出：可序列化、按 card ID 去重的 `trainingCards`；每项保留类型、稳定 `itemKey`、
     当时显示 code 与是否有资料，供 Worker、记录和反馈 UI 共用。
   - 联想词按原始完整 pair 创建；公式按稳定 targets 创建；缺少资料仍返回卡。奇数末尾与
     parity 按 MVP 边界跳过并留测试。
   - 完成标准：候选打乱、最终 BLD 记录和反馈面板对同一打乱得到相同 card ID 集合；
     CFOP code 与分析路径不调用该解析器。

4. [x] **把 BLD 公式叠加位过渡纳入同一个公式卡解析器。**
   - 棱、角分别取 `edgeFloatingPosition` / `cornerFloatingPosition`；匹配和查库使用稳定
     sticker target，只在显示或新增预填时用当时字母表映射为字母。
   - 每个原始 pair 先查直接公式。直接公式已填写时只返回它，不拆分。
   - 直接公式未填写且原 pair 已包含叠加位时，返回一张未填写的直接公式卡，不再拆分。
   - 直接公式未填写且原 pair 不包含叠加位时，按原顺序返回“第一 target → 叠加位”和
     “叠加位 → 第二 target”两张卡，不递归。例如角叠加位 `UBR` 映射为 `G`，`YA`
     未填写时，公式卡为 `YG` 与 `GA`；联想词卡仍只有 `YA`。
   - 两张子公式分别查内容与 Knowledge Card 状态，无论是否填写都进入候选平均分；缺失的
     子公式从 `0` 熟悉度开始。
   - `BldCodeText` 触发文本仍显示原 `YA`。公式区可显示 `YG` / `GA` 两条实际公式、
     交换子和各自熟悉度；缺失项显示“新增公式（`YG`）”，两条都缺失显示两个独立按钮。
   - 根据新反馈模型，悬浮窗不再显示四档评分按钮；问题反馈只在本局结算面板进行。
   - 不修改推荐 code 文本、`BldSolveCode` 既有字段、实际阶段识别、DNF 补全、回放 code、
     公式内容 schema 或公式浏览矩阵，也不自动合成/保存原 `YA` 公式。
   - 完成标准：覆盖直接公式优先、已含叠加位不拆、一空/两空子公式、自定义字母表、棱角
     对称、按钮预填、原 code 不变，以及两张子公式都进入评分。

5. [x] **实现纯函数反馈更新、单卡 needScore 和候选平均分。**
   - 输入为去重的本局 card IDs、BLD outcome、显式问题标记和统一时间；输出新卡状态，
     不直接访问 IndexedDB、React 或 CFOP 数据。
   - completed：未标记卡使用 `normal`，问题卡使用显式程度。DNF：全部卡增加曝光，仅问题卡
     改 familiarity / issue 字段。
   - needScore 在一次快照时间上计算；候选循环内不重复读时钟。缺失状态与空资料统一视为新卡。
   - 完成标准：平均分不随 code 长度线性增大；新卡/久未出现卡上升；最近卡下降；DNF
     “其他 / 不确定”不批量降分。

6. [x] **替换 BLD Worker 候选选择，不改合法打乱生成器。**
   - 主线程只传可序列化卡状态、已填写公式 keys、联想词 codes 和最近 5 把 BLD card IDs；
     Worker 仍先遵守原 BLD 筛选、code 长度和状态合法性，再解析卡和评分。
   - `Adaptive` 使用 64 候选 → Top 10 → 加权随机；Worker 将选中项的 `trainingCards`
     与 `scramble` / `code` 一同返回，不在 UI 再解析。
   - 受限路径仍只求解最终选中的一个状态；普通路径仍尊重 `MAX_ATTEMPTS`。若 64 候选延迟
     不可接受，先降到 50，不改变算法结构。
   - 完成标准：确定性随机源证明只从 Top 10 选择且不会总选第一；BLD Random 不创建
     64 个候选；CFOP Worker/生成链路不接收该上下文。

7. [x] **打通 selected BLD scramble → session → solve record 的训练卡快照。**
   - 涉及：`bldTypes.ts`、`bldGeneratorMessages.ts`、`bldScrambleClient.ts`、
     `types/session.ts`、`solveSessionController.ts`、`types/records.ts`、
     `createBldSolveRecord.ts`。
   - 自动与手动 BLD 打乱都在生效时快照训练卡；之后改变公式库、字母表或叠加位，不重算
     当前 session 与历史记录。
   - 保留 `progress.units` 作为玩家实际复原的真相源；`trainingCards` 不得替换阶段、
     推进步骤或 DNF 判定。
   - 完成标准：新 BLD 记录保存 card 快照；旧 BLD 记录仍可查看/回放但不猜测历史卡；
     重新分析只更新 `progress`；CFOP record schema 不变。

8. [x] **把 BLD 评分放进刚结束的复盘页，并保持下一把连续生成。**
   - 本项只改 BLD。completed 或 DNF 后，`finishSolve` 立即按反馈前的 recommendation
     snapshot 生成第 `n+1` 把；评分流程不能暂停生成，也不能在评分提交后取消、替换或重算
     已经生成的打乱。第 `n` 把评分从第 `n+2` 把起生效。BLD `Random` 同样保持立即生成，
     但不读取评分；CFOP 的完成、DNF、复盘和下一把时序全部不变。
   - 评分区渲染在 `BldReplayCode` 的“玩家实际复原 code”正下方、玩家序列和下方回放区域
     之前；不再放进公式或联想词悬浮窗。悬浮窗只负责查看实际资料、熟悉度和新增入口。
   - 评分区只属于“刚刚 completed / DNF 后由系统自动打开的这一条 BLD solve record”。
     App 维护一次性的 `latestFeedbackRecordId`（或等价临时状态）：从历史记录打开同一条记录
     时不显示评分区；关闭刚结束的复盘页后再从历史进入也不恢复；刷新页面也不恢复。
     已持久化的 `knowledgeFeedback` 只负责防止重复结算，不能反向让历史页显示评分入口。
   - completed 后显示紧凑的“本局有问题？”入口；玩家只有发现问题时才选择“有点卡”或
     “忘了 / 不会”，并可多选本局联想词卡或公式卡。若玩家未报问题即关闭刚结束的复盘，
     按 completed 默认正常结算，但不能阻塞已开始的下一把生成。
   - DNF 后默认展开“联想问题 / 公式问题 / 其他或不确定”。联想问题仍可从本局训练卡中选择；
     公式问题除系统候选外，必须提供一个空白 code 输入位，因为系统推荐 code 不一定是玩家
     实际操作错误的公式。
   - DNF 手填公式至少包含“棱 / 角”类型和两字母 code；使用该 solve record 保存的 BLD
     settings snapshot 校验字母，并映射为稳定 sticker targets，不能按当前全局字母设置解释
     历史输入。无效或无法映射的 code 不可提交。
   - 手填 code 进入与悬浮窗、算法候选相同的叠加位过渡解析：例如角 `YA` 未填写且当前角
     叠加位为 `UBR`、其字母为 `G` 时，预览并评分 `YG`、`GA` 两张公式卡；若 `YA` 已填写
     或包含叠加位则不拆。即使公式资料未填写，也允许作为熟悉度初始为 `0` 的卡提交。
   - 评分区拥有独立表单状态。展开、输入、选择、提交或保存失败都不得 seek、暂停、重置回放，
     也不得抢占下方回放控件的键盘与点击操作。
   - 关闭刚结束的复盘或显式提交时，一次性结算 cards 和 solve 的 `knowledgeFeedback`。
     DNF 未选择具体问题时只记 exposure，不批量降分；保存失败保留草稿并允许重试，成功后
     禁止重复提交。结算完成后刷新供后续请求使用的 recommendation snapshot，但不得改动
     已经生成的第 `n+1` 把。
   - 完成标准：覆盖 completed / DNF 后立即生成下一把、第 `n` 把评分只影响第 `n+2` 把、
     历史记录与刷新后不显示评分区、DNF 手填 code 的校验/稳定 target 映射/叠加位拆分、
     评分操作不影响回放、一局多卡问题、快速双击、失败重试、默认结算和幂等性回归。

9. [x] **收口 BLD 模式设置、旧 UI 和迁移。**
   - 在 BLD 打乱面板的筛选与 code 长度旁增加 `Random / Adaptive`，保存为
     `bldRecommendationMode` solve preference；不新增训练强度滑杆。
   - 移除 BLD 设置中的两个旧记忆推荐开关和 FSRS 参数区。只迁移模式选择：旧设置
     任一推荐开关开启时迁移为 `Adaptive`，否则为 `Random`；该迁移不携带任何旧熟悉度。
   - 移除 `BldCodeText`、`BldRecommendedCode`、`BldReplayCode` 与 `App` 间的四档
     review handler；悬浮窗只保留资料、新增入口和可选熟悉度。
   - 完成标准：旧设置/偏好只迁移一次；新控件只在 BLD 出现；CFOP 设置与 preference 不变；
     BLD Random 不受 Adaptive 数据影响。

10. [x] **完成 BLD 端到端验收和运行时文档同步。**
    - 单元/集成：卡解析、叠加位、EMA、needScore、去重平均、Top K 加权随机、重复惩罚、
      Worker 快照、新旧 BLD 记录、反馈幂等和 Random 不变。
    - 浏览器：completed / DNF 后无需操作即开始生成下一把、评分只出现在刚结束记录的玩家
      实际复原 code 下方、历史 BLD 回放无评分区、评分表单不影响回放、多卡问题、DNF 三类
      归因及手填错误公式、失败重试、悬浮窗无评分且指针安全、`YA` 文本不变但显示
      `YG` / `GA`，Adaptive 不连续轰炸相同弱卡。
    - 性能：记录 BLD 1、24、64 候选 Worker 时间；界面不阻塞，过时 job 不覆盖新打乱。
    - 边界回归：至少跑 CFOP 键盘 solve、蓝牙映射相关测试和 CFOP record 测试，证明改动没有
      越过 BLD 边界。
    - 运行 `npm test`、`npm run build` 和 `git diff --check`，再同步
      `feature-flows.md`、README 和 Changelog；发布后将本节压缩为结果摘要。

## 可选后续优化（不阻塞 MVP）

- 保存完整 feedback event log，用于撤销、重放和参数离线评估；MVP 只保存每个 BLD solve
  的最终反馈。
- 根据 BLD 实测调整 candidate count、Top K、EMA、新卡/时间奖励和重复惩罚，再考虑训练强度；
  首版不向用户暴露参数。
- 增加 parity Knowledge Card 与对应公式库类型，或允许公式曝光改用实际 `progress.units`。
- 只有 MVP 证明有效后再评估 FSRS、Knowledge Tracing、Bandit/AI、自动停顿推断、个性化
  参数训练、独立复习队列和学习统计。
- 将 BLD knowledge cards 与反馈纳入跨设备原子备份；当前仍不增加账号、云同步或后端训练。

## 需要注意的架构风险

- **训练目标与玩家实际公式可能不同。** 推荐必须在 solve 前按打乱 code 评分，而玩家可能采用
  不同 cycle break 或顺序。MVP 将打乱时卡快照定义为“训练目标”，但绝不拿它伪造
  `progress.units`；若实测发现公式正反馈误归因，再切换为实际玩家 units。
- **反馈与下一把存在有意的一轮错位。** completed / DNF 后先用旧 snapshot 生成第 `n+1` 把，
  再异步结算第 `n` 把；不得为追求即时生效取消或重算第 `n+1` 把。实现需保证较晚完成的
  IndexedDB 写入不会覆盖更新的 cards / snapshot，且第 `n` 把反馈最迟从第 `n+2` 把起可见。
- **字母表带来两种 ID 稳定性。** 公式卡持久化稳定 targets；联想词卡按现有语义绑定字面 code。
  修改字母表会产生新联想词卡，不得把旧卡错误映射到新 targets。
- **公式库变化会改变未来卡分解。** 日后新增直接 `YA` 后，未来 BLD 打乱应从 `YG + GA`
  切回 `YA`；历史 solve 必须继续使用当时快照。
- **空资料可能短期占据高分。** 大量 `0` 熟悉度新卡会接近同分；新卡奖励、重复惩罚和加权
  随机必须共同保证探索性，不能固定轰炸同一组 code。
- **64 候选必须实测 Worker 成本。** 普通 BLD 路径的 scramble/encode 工作量约为当前
  24 候选的 2.7 倍；没有基准前不继续提高候选数。
