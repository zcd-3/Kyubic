# Kyubic Roadmap

> Kyubic 当前处于快速开发阶段。本文件按功能主题和成熟度记录方向，不承诺目标版本或日期。
> 当前运行时事实以 [`feature-flows.md`](feature-flows.md) 和源码为准，具体变更历史以 Git commit 为准。

## 维护方式

- 一个 commit 聚焦一个可说明的功能主题；提交说明优先使用 `feat(bld): ...`、`fix(replay): ...`、
  `docs: ...` 这类简短范围标识。
- roadmap 只记录跨提交方向、边界和关键决策，不复制逐文件任务清单。
- 未形成正式 release 的重要用户可见变化汇总到 `CHANGELOG.md` 的“开发中”；普通内部调整
  只保留在 Git 历史中。
- `package.json` 在快速开发阶段固定为 `0.0.0-development`，不随日常功能批次变化。

## 当前基线

- CFOP 与 BLD 的计时、阶段分析、历史记录和真实时间回放已经形成完整本地流程。
- BLD 公式库、联想词库、FSRS 熟悉度与推荐打乱已经接入；资料和设置保存在当前浏览器。
- PWA 可离线使用；Web Bluetooth 继续保持玩家手动选择和连接。

## 功能方向

### BLD 叠加位语义（待设计）

棱、角叠加位目前只保存和展示，不参与编码、打乱生成、阶段识别、回放或资料匹配。后续只有在
这些路径的统一语义和回归样例明确后再接线，避免各模块分别解释同一设置。

### 学习流程扩展（候选）

- 是否保存 review log 并支持 FSRS 参数优化。
- 是否提供包含 review cards 的跨设备原子备份格式。
- 是否需要独立复习队列、每日任务或到期列表。

这些能力当前没有实现承诺；正常 BLD 打乱中的薄弱项推荐已覆盖现阶段需求。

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
