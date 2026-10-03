# Kyubic 项目审查与改进建议

审查日期：2026-10-03（Asia/Hong_Kong）。源码基线：`84847c7`。

## 结论

项目的核心求解、BLD 编码和回放已有较充分的正常路径测试，当前可以构建运行。主要风险集中在**数据写入失败、导入边界和异步状态一致性**，建议先处理这些问题，再增加功能。

本轮发现 **8 项功能或可靠性问题**，其中 5 类问题通过独立检查复现，另 3 项由源码调用链确认。依赖审计报告 **4 个受影响依赖项：2 高危、2 中危**，均在开发工具链；生产依赖审计为 0 告警。依赖项数量不等于独立漏洞数量，也不代表生产页面存在 4 个可远程利用的漏洞。

本轮交付为现有改动提交、审查报告和复现证据；以下问题**尚未修复**，依赖版本也未更新。

## 范围和验证

- 扫描源码、测试、静态资源、配置、依赖锁文件和文档；当前跟踪的 TypeScript/TSX 文件共 164 个，其中 47 个测试文件，合计约 2.7 万行。
- 深入检查会话计时与动作输入、CFOP/BLD 记录生成、受限/专项打乱、推荐与反馈、历史数据与备份、IndexedDB/localStorage、Worker、回放、蓝牙连接和 PWA 配置。全目录扫描不等同于逐行形式化验证。
- 开始时有 37 个已修改文件及 11 个新增文件，已作为 `84847c7 feat: expand BLD practice and local data backup` 提交。保留既有功能；`.env.local`、`node_modules`、`dist` 未纳入提交。当前未配置 Git remote，没有推送。

| 检查 | 结果 | 范围说明 |
| --- | --- | --- |
| `npm.cmd test` | 47 文件、347 测试通过 | 现有测试基线 |
| `npm.cmd run build` | 通过 | TypeScript 与 Vite/PWA 构建；存在大分块提示 |
| `git diff --check` / 暂存区检查 | 通过 | 无新增空白格式错误 |
| 独立缺陷复现检查 | 7 个断言场景通过 | 断言的是缺陷确实发生，不能解释为这些功能无 bug；临时测试文件已移除 |
| 生产构建浏览器检查 | 首页、CFOP 打乱、BLD 打乱和推荐 code、历史汇总可用 | 使用独立的 `127.0.0.1:4179` 测试 origin；无控制台错误 |
| 活动会话中的汇总窗口 | 已复现 | 键盘完成打乱进入 BLD 复原后仍可打开汇总，计时继续 |
| `npm.cmd audit --json` | 2 high、2 moderate | 已成功访问 npm 官方漏洞库 |
| `npm.cmd audit --omit=dev --json` | 0 告警 | 仅表示本次漏洞库未报告生产依赖问题 |
| 凭据模式扫描 | 未命中常见私钥/token/密钥赋值模式 | 扫描当前源码、文档、静态资源和配置；未读取 `.env.local`，未审计完整 Git 历史 |

没有进行真实 Moyu 硬件、安装版 PWA、断网冷启动、跨浏览器、真实磁盘配额耗尽或浏览器进程强制中断验收。未对线上站点做渗透测试。

## 发现的问题

优先级：P1 = 优先处理的数据完整性/主要流程问题；P2 = 随后处理的可恢复性或局部正确性问题。它们是项目修复优先级，与 npm 的漏洞严重程度分别计量。

### R1 · P1 · 导入校验允许损坏记录覆盖原有数据

**位置：** [historyGroupData.ts](../../src/history/historyGroupData.ts) 第 177–218 行；[BldReplayCode.tsx](../../src/replay/BldReplayCode.tsx) 第 39 行。

`isValidRecord()` 不检查 BLD 的 `settings/progress/units`，也不完整检查暂停、阶段边界、版本、输入枚举和动作语义。只需保留一条合法记录的通用字段，将其改为 `method: "bld", bld: { version: 3 }`，就能通过导入，随后渲染回放时访问 `progress.units` 抛错。负数时长、负数/非整数动作索引及任意动作字符串也能通过。

**影响：** 用户确认导入后，错误记录可以替换有效历史；打开该记录可能导致界面崩溃。完整备份中的历史同样经过此解析入口，因此也受影响。这是需要用户导入文件才能触发的输入验证/可用性问题，未发现由此执行脚本的路径。

**证据：** 两项独立检查分别复现“接受畸形 BLD 后渲染抛错”和“接受负时间/非法动作”。

**建议：** 在写入前集中验证完整记录结构及时间/索引范围，按 CFOP/BLD 校验分支数据，复用现有动作解析器；旧格式通过明确迁移处理。补充“一条坏记录导致整批拒绝且原组不变”的测试。回放增加可恢复的错误展示，但不能以此替代导入校验。

### R2 · P1 · 后续保存会丢掉先前失败记录的重试入口

**位置：** [App.tsx](../../src/app/App.tsx) 第 165、318–340、403–427 行；[solveSessionController.ts](../../src/session/solveSessionController.ts) 第 814–817 行。

`pendingSave` 只保存一条记录。A 局保存失败后，继续完成 B 局：若 B 成功，`onRecordSaved` 无条件清空 `pendingSave`；若 B 也失败，则 B 替换 A。控制器在等待保存完成之前已经 `reset()`，因此后续开局是正常可达路径。

**影响：** A 尚未进入 IndexedDB，却失去重试入口；刷新后无法恢复。正常成功路径测试覆盖不到这个问题。

**证据：** 源码调用链确认；未在浏览器中制造真实存储失败。

**建议：** 最小修复是保存失败后阻止继续开局，并提供重试和导出失败记录；若必须连续练习，再采用按记录 ID 管理的待保存集合。成功回调只移除自身 ID。验收覆盖 A 失败/B 成功、A/B 均失败、重试期间再完成一局。

### R3 · P1 · 全量恢复不具备统一事务，失败回滚可能提前中止

**位置：** [App.tsx](../../src/app/App.tsx) 第 710–746 行；[BldLibraryRepository.ts](../../src/bld/BldLibraryRepository.ts) 的 `replaceBackupData()`。

恢复先写三项 localStorage，再提交三类 BLD 数据的事务，最后通过另一事务替换历史。两次 IndexedDB 事务之间关闭页面会留下新资料库和旧历史。捕获失败后，回滚又从写设置开始；任何一项回滚写入再次失败，后面的资料库/历史恢复均不执行。设置窗口顶部关闭按钮和 Esc 在 `transferring` 时也未统一禁止，导入期间可能提前恢复输入。

**影响：** 备份恢复只完成一部分，界面状态与持久化状态不一致；错误提示可能变成回滚错误，遮蔽最初故障。

**证据：** 源码事务和异常链确认；未把真实配额耗尽或进程中断当作已验证结果。

**建议：** 这四类数据本来就在同一 IndexedDB 中，应在一个事务内替换。localStorage 无法与 IndexedDB 共享事务：先保留精确原值，逐项记录成功写入，回滚失败也要继续其他补偿并汇总错误；如要求掉电恢复，再考虑把备份内设置也迁入同一数据库。恢复操作期间统一阻止关闭、并发保存和新会话。验收在每个写入边界注入失败，检查所有旧数据是否保留。

### R4 · P1 · 活动会话打开弹窗会静默丢弃动作

**位置：** [HistorySidebar.tsx](../../src/history/HistorySidebar.tsx) 第 81–84 行；[App.tsx](../../src/app/App.tsx) 第 600–607、792–808 行；[SolvePage.tsx](../../src/solve/SolvePage.tsx) 第 177–219 行；[solveSessionController.ts](../../src/session/solveSessionController.ts) 第 980 行。

“汇总”只检查 loading/busy，不检查正在观察或复原；资料库、记忆状态和设置也能在活动会话打开。这些入口调用 `setInputSuspended(true)`，此后控制器直接忽略动作，但状态仍为 `inspection/solving`，计时继续。

**影响：** 键盘输入被吞掉；若连接实体魔方且用户继续转动，实际魔方与内部状态会失配，关闭弹窗也不会补回丢失动作。

**证据：** 浏览器实际进入 BLD 复原后打开汇总，计时从 1m14.86s 继续到 1m34.52s。独立控制器检查确认挂起期间动作未进入 `solveMoves`，状态仍为 `solving`。实体魔方失配是根据同一输入分支得出的影响判断，未做硬件复现。

**建议：** 对所有会挂起输入的入口使用一致的会话状态限制；如果产品确实需要边复原边浏览，保留硬件动作采集，而只禁止会污染输入的键盘快捷键。不要默默停止记录物理动作。验收覆盖观察、复原、打乱过程中打开各弹窗及关闭后的行为。

![复原进行中打开历史汇总的浏览器证据](2026-10-03-solving-dialog.png)

关闭弹窗后，页面仍显示“复原中”，汇总、资料库和设置入口保持可用：

![活动会话和仍可使用的管理入口](2026-10-03-solving.png)

### R5 · P2 · 熟悉度和反馈记录分开提交

**位置：** [createBldSolveRecord.ts](../../src/records/createBldSolveRecord.ts) 第 117–159 行；[App.tsx](../../src/app/App.tsx) 第 883–902 行。

`saveBldKnowledgeFeedback()` 先提交知识卡，再提交记录上的 `knowledgeFeedback`。第二步失败时，数据库中的熟悉度已经变化，记录却仍显示未结算，界面中的知识卡也未更新。

**证据：** 使用 fake-indexeddb 保存实际记录和知识卡，在记录更新处注入失败后，读取到知识卡 `exposureCount: 1`，而该记录没有 `knowledgeFeedback`。现有重试测试传入原来的空数组，未验证持久层的一致性。

**建议：** 在覆盖知识卡和 solve-records 的同一个事务里读旧值、结算并写入结算标记。使用记录 ID 做幂等检查，避免多窗口重复结算。验收失败时两边都不变，重复执行也只计一次。

### R6 · P2 · Worker 致命错误后重试仍发送给原 Worker

**位置：** [bldScrambleClient.ts](../../src/bld/bldScrambleClient.ts) 第 49–55、90 行；[cubeSolverClient.ts](../../src/analysis/cubeSolverClient.ts) 第 44–50、86 行。

`error` 处理只拒绝当前 pending 请求，没有终止并清除 Worker 引用。脚本加载失败或 Worker 已无法继续工作时，下一次 `ensureWorker()` 仍返回同一对象，新请求可能一直等待。同步创建/发送失败也未清理已登记的 pending 项。

**证据：** 分别模拟 BLD 和 CFOP Worker 错误，第一次请求被拒绝；第二次请求仍向同一个实例发送，没有创建新 Worker，也没有终止原实例。真实网络故障未注入。

**建议：** 统一错误收尾：终止失效实例、清空引用和 pending，下一次重建；发送阶段同步异常也撤销当前请求。仅在明确需要时添加合理超时和取消，不引入新 Worker 抽象层。

### R7 · P2 · 禁止 localStorage 时设置降级逻辑无法执行

**位置：** [App.tsx](../../src/app/App.tsx) 第 91 行；[appSettingsRepository.ts](../../src/settings/appSettingsRepository.ts) 第 17 行。

App 每次渲染直接访问并删除 `kyubic.webdav.v1`；设置仓库构造参数也直接读取 `localStorage`。浏览器 getter 抛出 `SecurityError` 时，异常发生在 `load()` 内部 try/catch 之前。可选链只能处理 null/undefined，不能捕获 getter 抛错。

**证据：** 将 localStorage getter 模拟为抛出 `SecurityError`，构造设置仓库立即失败。App 的直接访问有同样问题；未把它归因为 PWA 或蓝牙协议故障。

**建议：** 复用其他仓库已有的安全 `browserStorage()` 模式。若保留旧设置清理，将其移入只执行一次、带异常捕获的初始化逻辑。验收存储禁用时仍能启动，保存设置时给出明确失败提示。

### R8 · P2 · 重新分析后回放控制器仍使用旧阶段

**位置：** [ReplayPage.tsx](../../src/replay/ReplayPage.tsx) 第 93–112 行；[ReplayCubeViewer.tsx](../../src/replay/ReplayCubeViewer.tsx) 第 15–24 行；[replayController.ts](../../src/replay/replayController.ts) 第 105、259–260 行。

构建回放的 `handleAdapter` 闭包使用完整 `record`，但依赖只有 `[record.id]`。重新分析保留 ID、替换 moves/steps 后，阶段表渲染新数据，适配器回调和控制器仍持有旧记录。点击新的阶段可能跳转到旧时间，新增阶段也可能找不到。

**证据：** 源码依赖链确认；未制造旧分析记录做浏览器集成复现。

**建议：** 让回放控制器随分析内容变化重建或明确更新记录；反馈标记变化不必重置播放器。增加同 ID、不同阶段边界的重新分析验收，核对阶段表、时间轴、跳转和高亮一致。

## 安全与依赖

| 依赖 | 当前锁定/安装版本 | npm 级别 | 关系与实际暴露 | 建议 |
| --- | --- | --- | --- | --- |
| `vitest`、`@vitest/mocker` | 4.1.10 | 各 moderate | 同一目录穿越/文件读取公告计为两个依赖项。项目执行 `vitest run`，未配置公开 mocker 插件服务 | 更新到 4.1.11 或兼容的更新修复版本 |
| `brace-expansion` | 2.1.4、5.0.9 | high | 经 Workbox → glob/minimatch 或 filelist 引入，公告涉及递归栈耗尽和 CPU DoS；当前未发现生产页面向它传递用户输入 | 两个版本分支分别更新到至少 2.1.7、5.0.12 |
| `fast-uri` | 3.1.5 | high | 经 Workbox → ajv 引入；URI 解析/序列化公告包含主机混淆等问题，当前没有该包驱动的应用后端请求入口 | 更新到至少 3.1.8，并验证上游兼容性 |

版本与触发条件已核对维护者公告：[Vitest](https://github.com/vitest-dev/vitest/security/advisories/GHSA-82fw-gwwq-j7x9)、[brace-expansion CPU DoS](https://github.com/juliangruber/brace-expansion/security/advisories/GHSA-q2hr-2g5m-vwhr)、[brace-expansion 栈耗尽](https://github.com/advisories/GHSA-qhr7-859c-m2p7)、[fast-uri 主机规范化](https://github.com/fastify/fast-uri/security/advisories/GHSA-hrr3-gc8f-f4qj)、[fast-uri authority 注入](https://github.com/advisories/GHSA-qw65-cvwx-89v3)。公告与漏洞库会更新，发布前应重新审计。

建议在独立依赖提交中预览兼容升级，检查 lockfile 差异后运行全量测试、构建和审计。不要直接 `npm audit fix --force` 升级大版本。

当前应用源码未发现 `eval`、`new Function`、`dangerouslySetInnerHTML` 或 `innerHTML` 注入入口，也未发现应用层 `fetch` 业务请求。它是本地数据为主的静态前端，`server` 当前没有源文件。第三方运行时代码、全部 Git 历史和部署服务器配置不在这些结论范围内。

所有 JSON 导入仍缺少显式文件大小、条目数和动作数上限，且在主线程读入解析。建议先检查 `file.size`，再限制每条记录动作量和嵌套结构；这是资源消耗防护建议，本轮未用大型恶意文件压垮浏览器，也不将其表述为已证实的远程攻击。

## 推荐的改进顺序

| 顺序 | 方向 | 最小可交付结果 | 验收标准 |
| --- | --- | --- | --- |
| 1 | 保护用户历史 | 修复 R1/R2：严格导入、失败记录保留 | 无效文件不写入；后续局不会清掉失败记录 |
| 2 | 统一持久化事务 | 修复 R3/R5，限制恢复期间并发操作 | 任一写入失败不产生混合快照；反馈结算幂等 |
| 3 | 保持会话与回放一致 | 修复 R4/R8 | 活动会话不静默丢动作；重分析后跳转到新边界 |
| 4 | 修复可恢复性及开发依赖 | 修复 R6/R7，更新上述工具链依赖 | Worker 第二次请求可成功；存储受限可启动；审计结果重新记录 |
| 5 | 增补跨组件验收 | 保留现有单测，增加少量真实浏览器流程 | 打乱→观察→完成/DNF→保存→回放；备份往返；同 ID 重分析；写入失败恢复 |
| 6 | 验证真实设备与离线能力 | Windows 目标浏览器及安装 PWA 的固定验收表 | 手动连接、错误 MAC、断开/丢包、离线冷启动、版本更新均记录实际结果 |
| 7 | 控制长期数据量和首载体积 | 测量 1千/1万/10万条历史后再优化；分析构建资源 | 记录加载时间、渲染时间、导出峰值内存和首次缓存耗时，按测量结果验收 |
| 8 | 建立发布检查入口 | 复用 test/build/diff/audit 命令，配置远端时再接 CI | 使用锁文件可重现构建；检查失败阻止发布；发布前备份可恢复 |

### 性能方面的具体线索

- 本次主入口 JS 为 617.77 kB（gzip 191.36 kB），3D 动态块为 510.42 kB，触发 Vite 的 500 kB 提示。这是构建体积线索，并非已测量的加载性能结论。
- PWA 预缓存 155 项、8880.13 KiB；100 个字体文件共 4,588,268 字节。优先检查中文字体加载/缓存范围及 cubing 的非 3×3 模块、重复 Worker 产物。保留真实需要的离线字体和求解资源，避免仅为消除警告而破坏离线功能。
- `LocalSolveRepository.list()` 全量 `getAll()`、排序和克隆；历史侧栏渲染全部记录并重算 Best Ao5/Ao12；`summarizeHistoryGroup()` 使用 `Math.min(...completedTimes)`，极大数组存在参数数量上限。先测量，再做按组索引/分页、统计缓存和无展开运算的最小值计算。
- `App.tsx` 已同时承担控制器初始化、备份恢复、历史导入和反馈事务。优先把已经确认存在一致性问题的数据操作移到现有仓库层；不建议先全面重写组件、引入状态管理库或增加后端。

### 产品方向

近期最有价值的是让玩家清楚知道“记录已保存/待重试”、导入将覆盖什么、失败后如何恢复。其次是让 Adaptive 的反馈保存与下一局推荐状态可靠一致。继续维持玩家实际动作作为 BLD 复盘来源，专项练习严格满足所选长度，估算游玩时长保持估算标签。

本轮没有证据支持优先投入账号、云同步、新蓝牙协议、手机布局或正式间隔重复调度。它们会扩大维护范围，应在上述数据可靠性问题处理完成后，按实际使用需求另行排序。
