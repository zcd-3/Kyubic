# Kyubic Roadmap

> Kyubic 当前处于快速开发阶段。本文件按功能主题和成熟度记录方向，不承诺目标版本或日期。
> 当前运行时事实以 [`feature-flows.md`](feature-flows.md) 和源码为准，具体变更历史以 Git commit 为准。

## 维护方式

- 一个 commit 聚焦一个可说明的功能主题；提交说明优先使用 `feat(bld): ...`、`fix(replay): ...`、
  `docs: ...` 这类简短范围标识。
- roadmap 记录跨提交方向、边界和关键决策；正在设计的下一迭代可保留按依赖排序的
  验收型 TODO，实现并发布后再压缩为方向性摘要。
- 未形成正式 release 的重要用户可见变化汇总到 `CHANGELOG.md` 的“开发中”；普通内部调整
  只保留在 Git 历史中。
- `package.json` 在快速开发阶段固定为 `0.0.0-development`，不随日常功能批次变化。

## 当前基线

- CFOP 与 BLD 的计时、阶段分析、历史记录和真实时间回放已经形成完整本地流程。
- BLD 公式库、联想词库、Knowledge Card 熟悉度与推荐打乱已经接入；资料和设置保存在当前浏览器。
- PWA 可离线使用；Web Bluetooth 继续保持玩家手动选择和连接。

## 功能方向

### 辅助打乱纠错：等价完成当前目标步（已完成，待发布）

辅助打乱的纠错阶段曾只判断玩家是否抵消回“当前目标步之前”的状态，没有同时判断累计偏离
动作是否已经等价于当前目标步。现在每次纠错输入后都会检查这两种正确状态。

- 复现场景：下一个目标步骤为 `D`。玩家输入一次 `D'` 后进入纠错，红色提示为 `D`；
  再输入一次 `D'` 后，累计偏离为 `D2`，红色提示为 `D2`；第三次输入 `D'` 后，
  累计 `D'3` 等价于 `D`，已经正确完成当前目标步骤。
- 修复前结果：第三次 `D'` 后仍停留在纠错阶段，并显示红色 `D'`。
- 实现结果：每次纠错输入后都以实际 `CubeState` 为准，同时检查“回到已完成前缀”与
  “已完成前缀 + 当前目标步骤”。命中前者时退出纠错并继续等待当前步骤；命中后者时直接
  完成当前 token、推进到下一步骤。
- 验证结果：已补充上述 `D` / `D' D' D'` 回归，并保留原有完全抵消、普通错误序列、
  双层动作和蓝牙输入行为；红色序列只负责提示，不作为完成判定的真相源。

### 公开部署（待执行）

- 建立 Git remote，并在发布前确认仓库可见性、许可证和目标域名。
- 优先评估 Cloudflare Pages：`npm run build`，产物目录 `dist`。
- 部署后验证 HTTPS、PWA 安装与离线冷启动、Web Worker、IndexedDB，以及目标浏览器中的
  手动 Web Bluetooth 连接。
- 切换 origin 前先导出本地资料；IndexedDB 和 `localStorage` 不会自动迁移。

详细的历史方案保留在
[`archive/fsrs-learning-and-deployment-draft.md`](archive/fsrs-learning-and-deployment-draft.md)。

## 当前不纳入计划

- 手机等竖屏布局。
- 账号、云同步和跨 origin 自动迁移。
- Roux 实现。
- Moyu WeiLong V10 AI 之外的蓝牙协议。

这些是当前范围边界，不代表永久否决；只有明确进入优先级后才转为功能主题。

## 形成 release 时

1. 选择经过验证的 commit 作为发布候选。
2. 运行 `npm test`、`npm run build` 和 `git diff --check`，补充必要的浏览器验收。
3. 决定语义化版本，同步 `package.json` / lockfile，并把“开发中”摘要整理为发布记录。
4. 创建 `vX.Y.Z` Git tag 和对应 release；发布完成后再决定是否进入下一轮开发标识。
