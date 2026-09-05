# FSRS 学习与部署草案（历史记录）

> 状态：FSRS 记忆推荐已实现；网站上线部分仍为草稿。原开发节点为 `0.1.4`，未完成方向已转入 [`../ROADMAP.md`](../ROADMAP.md)。
>
> 版本关系：0.1.4 继承 0.1.3 的资料库浏览与离线 PWA，并新增本文件所述的 FSRS 记忆推荐；
> 仓库尚未配置 Git remote。

## 1. 已实现的 FSRS 记忆状态

- 使用 `ts-fsrs` 的 FSRS 调度器，不自行仿写调度公式，也暂不加入参数训练器。设置可调整
  目标记忆率（70–99%）和最大间隔（1–36500 天），内部权重继续使用库默认值。
- 公式卡键为 `formula:${formulaKey(entry)}`，继续使用类型、buffer 与两个有序稳定贴纸目标。
- 联想词卡键为 `mnemonic:${entry.code}`；同一 code 的公式和联想词是两张可独立评分的卡。
- IndexedDB 已升级为 v3，新增 `bld-review-cards`。每张卡保存 FSRS 的 due、state、stability、
  difficulty、reps、lapses 等当前状态；第一版不保存复习日志，也不训练个人参数。
- 熟悉度由 FSRS 当前 retrievability 与 stability 换算成 0–100 分；因此四档评分会立即拉开，
  分数也会随时间遗忘衰减。尚未评分的资料按 0% 处理；不存在的联想词也按 0% 处理，让玩家
  尽快遇到尚未建立联想的 code。

公式与联想词内容 schema 已移除 `memoryLevel`。旧 JSON 或 IndexedDB 对象即使包含该属性也能
继续导入/读取，但归一化时直接丢弃；旧值不会猜测成任何 FSRS 日期或状态，新版导出不再包含。

参考：

- [Anki 当前使用的调度算法](https://faqs.ankiweb.net/what-spaced-repetition-algorithm.html)
- [`ts-fsrs` TypeScript 实现](https://github.com/open-spaced-repetition/ts-fsrs)

## 2. 悬停评分

`App.tsx` 启动时一次加载公式、联想词和 review cards 到内存。推荐 code 与回放中的 code
悬停只查内存，不按悬停次数读取 IndexedDB。

设置中的“显示熟悉度”和“显示评分”开关分别控制百分比和评分按钮，不影响后台推荐。
对应开关开启时，每个已有资料区块显示当前熟悉度或提供四档评分：

- `忘记` -> Again
- `困难` -> Hard
- `记得` -> Good
- `简单` -> Easy

一次 code 出现首次评分时保留评分前卡片和时间，在一个 IndexedDB 读写事务中运行 FSRS 并
写入新卡；成功后才高亮选项并更新 React 内存。对同一次出现改选其他档位时，从同一份评分前
卡片和时间重新计算并覆盖，因此 `reps` 只增加一次。公式和联想词分别评分，互不覆盖。
缺少资料的 code 仍只显示原有新增按钮。

## 3. 算法推荐打乱

算法推荐不是 `BldScrambleFilter` 的新选项。设置界面提供两个互不冲突的开关：

- 按照公式记忆水平推荐
- 按照联想词记忆水平推荐

生成顺序固定为：

1. 先应用现有“不筛选 / 棱块全复原（只练角） / 角块全复原（只练棱）”。
2. 再应用打乱栏的 code 总长度上限（不限制或 1–13 的任一整数）。长度按二字母 code 单元
   计数，即 `ceil(棱 target 数 / 2) + ceil(角 target 数 / 2)`，理论上限为 8 + 5 = 13。
3. 推荐开关关闭时，返回第一条同时满足前两层的随机打乱。
4. 推荐开启时，在 worker 中收集最多 24 个已经满足前两层的候选。
5. 对每个候选的二字母 code 计算弱项占比；未评分资料权重为 1，已评分资料权重为
   `1 - 熟悉度分数`。不存在的公式权重为 0，不存在的联想词权重为 1。
6. 两个开关同时开启时，公式与联想词槽位一起参与平均分；二者不会互相排斥。
7. 用 `1 + 4 × 弱项分数` 做加权随机抽取，而不是固定选择最高分，保持打乱随机性同时提高
   薄弱资料出现比例。

长度筛选使用随机拒绝采样；`≤1` 等极低上限可能存在合法状态，但在 1000 次内仍很难命中。
达到尝试上限后不继续扩大循环，而是自动把当前和持久化选择改回“不限制”，再继续生成。

推荐权重只影响下一条打乱的选择。BLD 阶段识别仍完全依据玩家动作与 CubeState，不读取
推荐分数，也不把推荐 code 写入历史记录。

## 4. 当前未实现的学习扩展

- 不保存 review log，也不运行 FSRS 参数 optimizer；需要个性化参数训练时再加入。
- 资料 JSON 仍只备份公式或联想词内容，不包含 review cards；需要跨设备迁移学习状态时再设计
  一个原子备份格式。
- 不提供独立复习队列、每日任务或到期列表；当前入口只在正常 BLD 打乱中提高薄弱项比例。

## 5. 上线前公共步骤

当前仓库没有 remote。上线 0.1.4 前先核对发布提交；不要把 `.env.local`、`node_modules`
或 `dist` 加入仓库。发布前运行：

```powershell
npm.cmd test
npm.cmd run build
git diff --check
```

然后在 GitHub 新建仓库并推送 `main`。可使用网页创建空仓库后执行：

```powershell
git remote add origin https://github.com/<USER>/kyubic.git
git push -u origin main
```

如果使用 GitHub CLI，也可在确认公开/私有范围后执行
`gh repo create kyubic --source . --remote origin --push`。

## 6. Cloudflare Pages（推荐）

当前项目是纯静态 Vite 应用，构建命令和产物目录分别是 `npm run build` 与 `dist`。

1. 登录 Cloudflare Dashboard，进入 **Workers & Pages**。
2. 选择 **Create application -> Pages -> Connect to Git**，授权并选择 GitHub 仓库。
3. Project name 使用 `kyubic`，Production branch 选 `main`。
4. Build command 填 `npm run build`，Build output directory 填 `dist`，Root directory 留空。
5. 如需固定运行时，在 Environment variables 设置 `NODE_VERSION=22`。
6. 点击 **Save and Deploy**；之后 `main` 自动发布，其他分支/PR 获得 preview URL。
7. 在 `https://<project>.pages.dev` 验证 manifest、根 scope Service Worker、离线冷启动、
   Web Worker、字体、IndexedDB 和手动 Web Bluetooth 连接。
8. 自定义域名在 Pages 项目的 **Custom domains** 添加；切换域名前先从旧 origin 导出资料，
   因为 IndexedDB / localStorage 不会自动迁移到新域名。

官方入口：[Cloudflare Pages Git integration](https://developers.cloudflare.com/pages/get-started/git-integration/)。

## 7. GitHub Pages（备选）

若发布到 `https://<USER>.github.io/kyubic/`，先把 Vite `base` 设为 `/kyubic/`，并让 PWA 的
`start_url`、`scope` 和三个图标 URL 使用同一个 base。当前硬编码的 `/` 只能直接用于
`<USER>.github.io` 根仓库或自定义根域名。

1. 新增 `.github/workflows/deploy.yml`：checkout -> setup Node -> `npm ci` -> `npm test` ->
   `npm run build` -> upload `dist` -> deploy Pages。
2. GitHub 仓库进入 **Settings -> Pages -> Build and deployment -> Source**，选择
   **GitHub Actions**。
3. 推送 `main`，在 Actions 中等待构建与部署完成。
4. 验证项目子路径下的 manifest、图标、Service Worker scope、离线冷启动和刷新；任何资源
   请求落到站点根 `/` 都视为失败。

## 8. 验收标准

- `memoryLevel` 已从当前内容 schema 和导出移除，旧资料带该字段仍可无损读取。
- 四档评分一次原子更新一张 FSRS card；同一次出现改选只覆盖本次结果且 `reps` 不重复增加。
- 熟悉度与评分显示开关可独立关闭，分别隐藏百分比与评分按钮；推荐算法仍使用已保存卡片。
- 两个推荐开关可独立或同时开启，不改变棱角和 code 长度筛选选项。
- 设置中的 FSRS 目标记忆率与最大间隔会用于之后的每次评分调度。
- 打乱固定按棱角范围、code 总长度、算法推荐三层顺序处理。
- 推荐模式固定候选上限，偏向低熟悉度资料；无可推荐资料时退化为普通随机。
- 推荐信息不参与 BLD 玩家阶段识别。
- 上线后验证 HTTPS、PWA 安装、断网冷启动、worker、IndexedDB 和目标浏览器 Web Bluetooth。
