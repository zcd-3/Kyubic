# Kyubic：上传 GitHub 并部署到 Cloudflare Pages

核对日期：2026-10-20。以下命令在 Windows PowerShell 中执行。

采用这条流程：本地项目 → GitHub 保存源码 → Cloudflare Pages 自动构建并发布网站。
部署完成后会获得一个 HTTPS 地址，之后把新提交推送到 `main` 就能自动更新。
当前项目的前端功能可用静态托管运行，无需额外配置数据库或应用服务器。

## 1. 准备账号和本地项目

准备 GitHub、Cloudflare 账号，以及已安装的 Git、Node.js 和 npm。
首次部署可以直接使用 Cloudflare 分配的 `*.pages.dev` 地址，自定义域名可稍后添加。

本次检查到的项目状态：

| 项目 | 当前情况 |
| --- | --- |
| 本地目录 | `D:\Kyubic` |
| Git 分支 | `main` |
| Git 远程仓库 | 尚未配置 |
| 工作区 | 已完成本地提交整理；后续修改仍需先提交再上传 |
| 构建脚本 | `npm run build`，执行 TypeScript 检查和 Vite 构建 |
| 构建输出 | `dist` |
| 本地验证环境 | Node.js `24.12.0`、npm `11.6.2` |

打开 PowerShell，进入项目并查看状态：

```powershell
Set-Location D:\Kyubic
git status --short
git branch --show-current
git remote -v
node --version
npm.cmd --version
```

这个目录已经是 Git 仓库，可以直接沿用现有提交历史。

### 先备份已有使用数据

如果你已经在本地网页里使用过 Kyubic，先在原来的地址打开：
**设置 → 本地数据 → 导出备份**，保存下载的 JSON。

上线后的网址与 `localhost` 使用不同的浏览器存储。到新网址后，通过同一位置的
**导入备份**迁移资料。导入会替换目标站点的本地数据，应先保存目标站点已有的备份。
将来从 `pages.dev` 换成自定义域名时，也要再做一次迁移。

### 检查上传范围

现有 `.gitignore` 已忽略 `node_modules`、`dist`、`.vite` 和 `*.local`，其中包括
当前的 `.env.local`。上传源码、`public`、配置文件和 `package-lock.json` 即可。

浏览器里的记录与设置不会随源码上传到 GitHub，也不会自动同步到 Cloudflare。
请把导出的个人数据备份保存在仓库之外；现有规则也不会自动忽略普通 `.env` 文件。

## 2. 在本地验证生产构建

首次安装依赖，或需要按锁文件重新安装时，运行：

```powershell
npm.cmd ci
```

然后执行：

```powershell
npm.cmd test
npm.cmd run build
```

每条命令成功后再继续下一条。`npm ci` 需要 `package.json` 和 `package-lock.json`
一致；这两个文件在修改依赖后应一起提交。

构建成功后，可在本地预览生产版本：

```powershell
npm.cmd run preview
```

打开终端显示的地址，通常是 `http://localhost:4173`。检查页面和主要功能，结束后按
`Ctrl+C` 停止预览。后续正式使用以线上 HTTPS 地址为准。

本次本地准备已通过 49 个测试文件、390 项测试，以及 `npm.cmd run build`，生成了
`dist/index.html`、PWA manifest 和 `dist/sw.js`。设置开关联动与联想词重复读音、保存反馈
已在 Edge 的隔离测试端口核对。Vite 提示部分 JS 分块超过 500 kB，属于体积提醒。
线上部署和真实蓝牙设备仍需在部署后验证。

## 3. 创建 GitHub 仓库并上传

### 3.1 创建空仓库

登录 GitHub，打开 [创建仓库](https://github.com/new)，填写：

| 选项 | 填法 |
| --- | --- |
| Repository name | 例如 `Kyubic` |
| Visibility | 想公开源码选 Public；也可以选 Private |
| Add README | 不勾选，项目已经有 README |
| Add .gitignore | 不添加，沿用本地文件 |
| Choose a license | 本次先不自动添加，之后根据发布意图单独确定 |

点击 **Create repository**，复制仓库的 HTTPS 地址，例如：
`https://github.com/YOUR_USERNAME/Kyubic.git`。

创建空仓库再推送已有项目，可以避免 GitHub 初始化文件产生独立提交历史。
参见 [GitHub 官方上传指引](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)。

### 3.2 提交准备发布的改动

本次本地准备已经完成提交。若 `git status --short` 没有输出，说明工作区干净，
可以跳过本节，直接执行 3.3。以后新增或修改内容时，再按本节提交。

先检查当前改动：

```powershell
git diff --stat
git diff
```

对已跟踪文件，可以逐块选择哪些改动加入本次提交：

```powershell
git add -p
```

交互时，`y` 表示加入这一块，`n` 表示跳过，`q` 表示退出选择，`?` 查看帮助。
需要上线的功能改动应加入提交；只有保存在 Git 提交里的版本会被上传和构建。
新增文件需要用 `git add -- 文件路径` 单独加入。

本指引和 README 入口可以这样加入：

```powershell
git add -- README.md docs/github-cloudflare-pages.md
git diff --cached --stat
git diff --cached
```

核对暂存内容后提交：

```powershell
git commit -m "Prepare Kyubic for Cloudflare Pages"
```

若 Git 提示没有作者信息，可为当前仓库配置姓名和邮箱后重试：

```powershell
git config user.name "你的 GitHub 显示名称"
git config user.email "你的 GitHub 提交邮箱"
```

### 3.3 关联远程仓库并推送

**把下面的 `YOUR_USERNAME` 和仓库名替换成你刚创建的实际值。**

```powershell
git remote add origin https://github.com/YOUR_USERNAME/Kyubic.git
git remote -v
git push -u origin main
```

按照凭据管理器提示完成 GitHub 登录。如果终端要求 HTTPS 密码，GitHub 不接受账户密码，
应使用凭据管理器或个人访问令牌。参见 [GitHub 身份验证说明](https://docs.github.com/en/get-started/git-basics/why-is-git-always-asking-for-my-password)。

推送完成后刷新 GitHub 仓库页面，确认能看到 `package.json`、`package-lock.json`、
`vite.config.ts`、`src`、`public` 和刚才的提交。

如果提示 `remote origin already exists`，先运行 `git remote -v` 核对地址；
地址正确就直接推送，只有确认原地址需要更换时才使用 `git remote set-url origin 新地址`。

## 4. 在 Cloudflare Pages 连接 GitHub

打开 [Cloudflare 控制台](https://dash.cloudflare.com/)，按以下顺序操作：

1. 进入 **Workers & Pages**。
2. 点击 **Create application → Pages → Connect to Git**。
3. 选择 **GitHub**，按提示安装并授权 Cloudflare 的 GitHub App。
4. 授权访问刚才的 `Kyubic` 仓库；只选择这一个仓库即可。
5. 回到 Cloudflare，选择仓库并进入构建设置。

控制台文字可能随版本调整，目标是创建 **Pages 的 Git 集成项目**。本指引采用 Pages 的
构建界面，表单应包含构建命令和输出目录。若看到要求填写 `wrangler deploy` 的部署命令，
说明进入了 Workers 的创建流程，应返回选择 Pages。

Cloudflare 支持连接公开和私有 GitHub 仓库；仓库设为 Private 并不会给发布的网站添加访问限制。
参见 [Pages Git 集成官方流程](https://developers.cloudflare.com/pages/get-started/git-integration/)。

### 构建设置照表填写

| Cloudflare 字段 | 填写值 |
| --- | --- |
| Project name | 例如 `kyubic`；如已被占用，换一个名称 |
| Production branch | `main` |
| Framework preset | `React (Vite)`；没有该选项时选 `None` 并手动填写下面两项 |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | 留空，使用仓库根目录 |
| Environment variable | `NODE_VERSION` = `24.12.0` |

Cloudflare 使用 Linux 环境，所以这里填写 `npm run build`。本地 PowerShell 指令中的
`npm.cmd` 用于 Windows。根目录也无需填写本机的 `D:\Kyubic`。

Node.js 版本先与本次本地验证保持一致。若环境分为 **Production** 和 **Preview**，
两边都设置 `NODE_VERSION`。Pages 支持通过这个变量指定版本，参见
[构建环境说明](https://developers.cloudflare.com/pages/configuration/build-image/)。

当前源码没有读取应用环境变量，无需把本地 `.env.local` 复制到 Cloudflare。
Pages 会安装依赖，构建命令填写 `npm run build` 即可。该命令和 `dist` 也是官方
[React (Vite) 构建配置](https://developers.cloudflare.com/pages/configuration/build-configuration/)。

点击 **Save and Deploy**，等待安装依赖、构建和上传完成。成功后打开控制台给出的生产地址，
例如 `https://kyubic.pages.dev`，实际名称以你的项目为准。

当前 Vite 和 PWA 配置使用站点根路径，适用于这个地址及自定义域名，无需为 GitHub
仓库名添加路径前缀，也无需开启 GitHub Pages。

## 5. 上线后检查与数据迁移

先使用桌面 Chrome 或 Edge，在正式 HTTPS 地址逐项检查：

- 首页、字体和 3D 魔方正常显示。
- CFOP、BLD 能生成打乱，完成操作后能保存并查看历史、打开回放。
- 设置、公式库、联想词库能保存，刷新后仍能读取。
- 原地址导出的 JSON 能在 **设置 → 本地数据 → 导入备份** 中恢复；核对历史组别和资料。
- 在有蓝牙硬件的电脑上点击连接，重新授权魔方，实际转动并检查动作接收。
- 等待出现 **离线资源已就绪**，再断开网络并刷新，检查核心功能能否继续使用。

Web Bluetooth 需要安全上下文和用户授权，且浏览器支持有限。应直接打开 HTTPS 网页并
点击连接按钮；新域名需要重新授权设备。参见 [Web Bluetooth 说明](https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API)
和 [Chrome 官方蓝牙文档](https://developer.chrome.com/docs/capabilities/bluetooth)。

项目目前按桌面横屏布局实现。部署后仍使用浏览器本地数据，不会因此获得账号或跨设备同步。
`localhost`、生产地址、预览地址和自定义域名之间的数据相互独立；换浏览器 profile
也需要导入备份。浏览器存储的来源隔离见 [localStorage 文档](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)。

## 6. 可选：绑定自己的域名

没有域名可以继续使用 `pages.dev`。已有域名时，在 Pages 项目中打开
**Custom domains → Set up a domain**，输入例如 `cube.example.com`。

| 域名情况 | 操作 |
| --- | --- |
| 域名 DNS 已由同一 Cloudflare 账号管理 | 在 Pages 中添加域名，按提示确认自动创建的 DNS 记录 |
| 域名 DNS 在其他服务商，使用子域名 | 先在 Pages 添加域名，再到 DNS 服务商添加 CNAME，如 `cube` 指向实际的 `项目名.pages.dev` |
| 使用根域名，如 `example.com` | 需要将该域名添加到同一 Cloudflare 账号，并在注册商处按要求切换到 Cloudflare nameserver |

CNAME 目标只填域名，不带 `https://` 或路径。先在 Pages 中关联域名，再配置 DNS；
只添加 CNAME 而未关联 Pages 项目可能出现 522。等待域名状态和证书生效后，用 HTTPS
检查网站。参见 [Cloudflare 自定义域名说明](https://developers.cloudflare.com/pages/configuration/custom-domains/)。

确定长期使用的网址后，将原地址的数据导出并导入该网址，之后固定使用它。

## 7. 后续更新与回滚

以后修改代码，按顺序执行并核对每一步结果：

```powershell
Set-Location D:\Kyubic
npm.cmd test
npm.cmd run build
git diff
git add -p
git diff --cached
git commit -m "说明本次更新内容"
git push
```

新增文件仍需单独加入。推送到 `main` 后，Pages 会自动构建并更新生产网站；
可在 **Deployments** 查看对应提交和构建日志。其他分支可按项目的分支部署设置生成
预览地址。这个自动更新行为由 [Pages Git 集成](https://developers.cloudflare.com/pages/get-started/git-integration/)提供。

已有页面可能仍由 PWA 缓存提供旧版本。保持联网、结束当前复原操作，看到
**新版本可用** 后点击 **更新**。无需通过清除网站全部数据来更新，清除站点数据可能删除本地记录。

如果新版本有问题，进入 Pages **Deployments**，找到之前成功的生产部署，在其菜单中选择
**Rollback to this deployment**。随后也应修复或撤销 GitHub 上的对应问题提交，
避免下一次自动构建重新发布问题版本。具体限制见 [Pages 回滚说明](https://developers.cloudflare.com/pages/configuration/rollbacks/)。
回滚网站不会还原浏览器里的个人数据，已打开的 PWA 也需要重新联网检查更新。

## 8. 常见问题

| 现象 | 优先检查 |
| --- | --- |
| GitHub 上没有最新功能 | 本地改动是否已经 commit 并 push；仅保存文件不会上传 |
| Cloudflare 找不到仓库 | GitHub App 是否授权这个仓库；检查账号或组织是否正确 |
| 不能选择 `main` | GitHub 空仓库需要先成功推送分支 |
| 构建报 Node.js 版本不支持 | 检查构建日志和 `NODE_VERSION`，使用本地已验证的 `24.12.0` |
| 构建报 TypeScript 错误 | 本地执行 `npm.cmd run build`，修复后提交推送 |
| 提示找不到 `package.json` | Root directory 留空，并确认文件在 GitHub 仓库根目录 |
| 找不到输出目录或出现空页面 | 确认构建成功，Build command 为 `npm run build`，输出目录为 `dist` |
| 推送提示远程有本地没有的提交 | 检查远程历史；首次应创建空仓库，已有远程内容时先核对并合并，避免直接强制推送 |
| 网站仍显示旧版 | 对照 Pages 的部署提交，联网后检查 PWA 更新；可用新浏览器 profile 辅助判断缓存 |
| 上线后历史为空 | 在旧地址导出备份，在正式地址导入，并核对浏览器 profile |
| 蓝牙无法使用 | 检查 HTTPS、浏览器支持、系统蓝牙与网站授权，再进行实机连接 |
| 自定义域名报 522 | 检查 Pages 是否已关联该域名，以及 CNAME 是否指向正确的项目地址 |
