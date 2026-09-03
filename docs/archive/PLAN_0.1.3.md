# Kyubic 0.1.3 功能与实现计划（已完成）

> 实施状态：已于 2026-08-11 完成实现与验证。
>
> 规划基线：`main` 分支，提交 `d917727`，当前版本 `0.1.2`（2026-08-11）。
>
> 本文只定义 0.1.3 的资料库浏览与离线 PWA 能力；现有求解、回放、
> Web Bluetooth、BLD 编码和资料导入导出语义保持不变。

## 1. 版本目标

0.1.3 包含两个功能组：

1. 公式库与联想词库增加“浏览”视图，用 A–Z 行列组成的 26×26 表格一次查看完整资料状态。
2. 联想词表格允许直接编辑全部 676 个 code，并由玩家主动点击“保存”后统一写入本地。
3. 公式表格只显示当前公式覆盖状态：有公式的格子显示勾选 SVG，没有公式的格子留空。
4. 将生产构建改为可安装 PWA。玩家第一次打开时需要联网；离线资源准备完成后，
   CFOP、BLD、计时、历史、回放、设置与两套资料库都可在断网后重新打开使用。

## 2. 当前源码基线

### 2.1 资料库

- `FormulaLibraryDialog.tsx` 与 `MnemonicLibraryDialog.tsx` 已负责新增、编辑、即时查询、
  JSON 导入和导出；“浏览”应接在这两个现有窗口中，不再建立第三套资料管理入口。
- `App.tsx` 启动时一次读取公式与联想词，并把记录保存在 React state；浏览表格直接使用这份
  内存数据，不按格子查询 IndexedDB。
- 公式的稳定键是 `type + buffer + hardCode`。可见字母必须通过当前 BLD 字母表在显示时换算，
  不能把 26×26 表格中的字母 code 另存为公式键。
- 联想词以两个大写字母为稳定键，天然对应 `AA` 至 `ZZ` 的 676 个格子。
- 两套资料已经位于 IndexedDB `cube-pulse` 的 `bld-formulas` 与 `bld-mnemonics` store；
  0.1.3 不需要升级数据库版本或迁移旧数据。

### 2.2 PWA 与离线基础

- 当前入口仍是 `src/main.tsx -> App.tsx`，没有客户端路由。
- 当前 `vite.config.ts` 只有 React 与 Worker 配置，没有 manifest、Service Worker 或 PWA 注册。
- 魔方求解、打乱与分析均使用本地依赖或本地 Web Worker；字体也已放在 `src/assets/fonts`。
- 用户记录、公式和联想词保存在 IndexedDB；设置、输入偏好与历史分组保存在 localStorage。
  PWA 只负责缓存应用资源，不复制或迁移这些用户数据。
- 当前 `public/favicon.png` 不是正方形，不能直接作为标准 PWA 安装图标使用。

## 3. 明确边界

- 不新增 React Router，也不改变 URL。这里的“页面”是现有库对话框内可切换的“管理 / 浏览”视图。
- 不在公式矩阵内新增、编辑或删除公式；公式仍通过现有新增、查询和编辑表单管理。
- 不给 676 个格子分别发起 IndexedDB 请求，不引入虚拟列表、表格组件或状态管理依赖。
- 不改变公式、交换子验证、JSON schema、`memoryLevel` 或稳定贴纸目标语义。
- 不增加云同步、账号、跨域数据迁移、后台同步或离线网络请求队列。
- 不自动重新加载正在使用的页面；新版本必须由玩家主动确认更新。
- PWA 不扩大既有设备支持范围。项目仍以桌面横屏 Chrome / Edge 为主要目标，
  Web Bluetooth 仍要求安全上下文、浏览器支持与玩家主动选择设备。

## 4. 共用浏览交互

### 4.1 入口与视图切换

两个资料库窗口的 header 都增加“浏览”按钮：

- 公式库：`导入 / 导出 / 浏览 / 关闭`。
- 联想词库：`导入 / 导出 / 浏览 / 关闭`。
- 点击“浏览”后仍停留在同一个 modal 中，用浏览视图替换现有左右两栏管理区。
- 浏览视图 header 提供“返回”；返回后恢复原管理视图与原表单内容。
- 公式浏览没有草稿，随时可返回或关闭。
- 联想词浏览存在未保存修改时，返回或关闭需要确认是否放弃；保存成功后不再询问。

不新增顶栏按钮或独立路由，可继续复用 `App.tsx` 已有的输入暂停与关闭恢复逻辑。

### 4.2 表格结构

- 使用原生 `<table>`，数据区固定为 26 行 × 26 列。
- 顶部列头与左侧行头均为 `A`–`Z`；格子 code 按“行字母 + 列字母”组成，
  例如第 A 行第 B 列是 `AB`，第 Z 行第 Z 列是 `ZZ`。
- 表格位于窗口中央的双向滚动容器中，行头和列头保持 sticky，不能压缩到不可读。
- 浏览窗口尽量使用可用视口宽高，但仍保留 modal 边界与关闭入口。
- 不把 26×26 数据区拆成分页，也不做搜索或筛选。

## 5. 联想词浏览与批量保存

### 5.1 格子内容

- 每个数据格都是一个原生 `<input type="text">`。
- 输入值是该 code 对应的 `word`；没有记录时显示空输入框。
- 每个输入框提供明确的无障碍名称，例如 `AB 联想词`；行列头继续提供视觉定位。
- 输入内容只修改浏览草稿，不立即写入 IndexedDB，也不立即改变 code 悬停内容。

### 5.2 草稿与变更语义

进入浏览视图时，以 `entries` 建立 `AA`–`ZZ` 的草稿：

- 新填写空白格：新增该 code 的联想词，`memoryLevel` 初始化为 `0`。
- 修改已有格：更新 `word`，保留该记录原来的 `memoryLevel`。
- 清空已有格：保存后删除该 code 的记录。
- 保存前统一使用现有 `normalizeMnemonicEntry` 规则 trim 文本；纯空白等同空格子。
- “保存”仅在草稿与进入浏览时的快照不同且当前未保存时可用。

### 5.3 原子写入

为 `BldLibraryRepository` 增加一个批量替换联想词的方法：

1. 在开启事务前验证全部非空草稿，任何无效数据都拒绝保存。
2. 在 `bld-mnemonics` 的单个 `readwrite` 事务中 `clear()`，再写入全部非空记录。
3. 事务失败时整批回滚，浏览页保留草稿并显示错误，不能出现只保存一部分格子的状态。
4. 成功后 `App.tsx` 用保存结果一次替换 `mnemonicEntries`，使查询、导出和 BLD 悬停立即看到新值。

676 条记录规模很小，不做增量 diff 写入、分批保存或并发队列。

## 6. 公式覆盖状态浏览

### 6.1 类型与当前设置

- 浏览页提供“棱 / 角”切换，默认继承公式库当前选择的类型；没有选择时默认“棱”。
- 每个类型只检查当前 BLD 设置中的对应 buffer 和当前字母表。
- 显示映射必须复用 `formulaDisplayCode` / `codeToHardCode` / `formulaKey` 的现有语义，
  或抽出一个由这些规则组成的纯 helper；不得建立第二套字母到贴纸的映射。
- 更换字母表或 buffer 后重新打开公式库，矩阵按新设置重新计算；IndexedDB 中的公式仍保存稳定贴纸目标。

### 6.2 格子内容

- 当前类型、当前 buffer 下存在对应公式：格子中央显示统一的勾选 SVG。
- 不存在公式、code 无法按当前字母表映射，或公式属于其他 buffer：格子留空。
- 格子不是输入框，也不可点击，不提供悬停详情或跳转编辑。
- SVG 使用 `currentColor`、`aria-hidden="true"`；单元格提供可访问文本，
  例如 `角 AB 已有公式` / `角 AB 暂无公式`。

## 7. PWA 实现方案

### 7.1 构建与 manifest

使用 `vite-plugin-pwa` 的 `generateSW` 模式生成 manifest、Service Worker 与预缓存清单，
不手写带版本号的缓存文件列表。新增内容：

- devDependencies：`vite-plugin-pwa` 与 React 注册 hook 所需的 `workbox-window`。
- `vite.config.ts`：加入 `VitePWA(...)`，显式使用手动提示更新策略，不使用 `autoUpdate`。
- manifest：`name` / `short_name` 为 Kyubic，设置中文描述、`lang: zh-CN`、
  `start_url: /`、`scope: /`、`display: standalone`、主题色、背景色与横屏方向。
- 在 `public/` 增加独立的 192×192 与 512×512 正方形 PNG；至少一个 512 图标声明为
  `purpose: "any maskable"`。现有非正方形 favicon 继续用于普通浏览器标签页。

### 7.2 预缓存范围

Workbox 的 `globPatterns` 必须覆盖生产构建实际用到的：

- `html`、`js`、`css`；
- PWA / favicon 图片与 SVG；
- 所有本地 `woff2` 字体；
- Vite 产出的 Web Worker、动态 chunk 与可能存在的 `wasm` 资源。

不能只依赖插件默认的 `js/css/html` 模式。构建后应直接检查生成的 precache manifest，
确认 CFOP solver、BLD scramble worker、cubing 动态资源与字体都已进入清单。

当前应用没有必须联网的 API，因此 0.1.3 不增加 runtime network cache 规则；所有应用资源走
版本化 precache，用户资料继续由 IndexedDB / localStorage 管理。

### 7.3 首次离线就绪与更新

在 React 入口附近增加一个小型 PWA 状态组件：

- 首次缓存完成后显示“离线资源已就绪”，让玩家知道此后可以断网重新打开。
- 发现新 Service Worker 时显示“新版本可用”，提供“稍后”和“更新”按钮。
- “更新”由玩家主动触发；`inspection`、`solving` 或其他不安全的会话状态下禁用刷新，
  提示完成当前还原后再更新。
- 注册或缓存失败只显示非阻塞错误，不影响当前在线页面继续使用。

Service Worker 必须位于站点根 scope。生产环境要求 HTTPS；localhost 只用于开发和验收。
缓存与本地资料均按 origin 隔离，部署域名变化不会自动带走旧域名的数据。

## 8. 建议源码落点

| 文件 | 计划改动 |
| --- | --- |
| `src/solve/FormulaLibraryDialog.tsx` | 增加管理 / 浏览视图切换与公式覆盖矩阵 |
| `src/solve/MnemonicLibraryDialog.tsx` | 增加浏览草稿、26×26 输入矩阵、dirty 状态与保存交互 |
| `src/solve/LibraryBrowseTable.tsx` | 仅在两个页面确实共享足够 markup 时提取原生表格壳；否则保留各自实现 |
| `src/bld/bldLibraryTypes.ts` | 增加 A–Z code 列表或公式覆盖计算所需的最小纯 helper |
| `src/bld/BldLibraryRepository.ts` | 增加联想词整批原子替换 |
| `src/app/App.tsx` | 接线批量保存结果与 PWA 状态所需的安全会话状态 |
| `src/PwaStatus.tsx` | 注册 Service Worker，显示离线就绪与手动更新提示 |
| `vite.config.ts` | PWA manifest、generateSW 与完整 precache 配置 |
| `public/` | 增加标准 PWA 安装图标 |
| `src/styles/global.css` | 浏览 modal、sticky 表头、格子输入框、勾选 SVG 与 PWA 提示样式 |
| `src/solve/BldLibraryDialogs.test.tsx` | 浏览入口、矩阵内容与只读 / 可编辑边界回归 |
| `src/bld/BldLibraryRepository.test.ts` | 批量替换、新增、修改、删除与事务失败回归 |

`LibraryBrowseTable.tsx` 不是预设必须新增的抽象。实现时先在现有 dialog 内完成；只有重复 markup
已经明显且提取后更短时才建立共享组件。

## 9. 实现顺序

1. 增加 `AA`–`ZZ` code 生成 helper，并测试数量、顺序与边界值。
2. 完成只读公式状态矩阵，确认棱 / 角、buffer 与字母表映射正确。
3. 完成联想词浏览草稿、dirty 判断、返回确认与 Save disabled 逻辑。
4. 增加 repository 批量原子替换，并接入 `App.tsx` 内存状态。
5. 加入表格与 modal 样式，验证 26×26 双向滚动、sticky 表头和键盘输入。
6. 生成标准 PWA 图标并配置 manifest。
7. 加入 `vite-plugin-pwa`、Service Worker 注册、完整 precache 与离线 / 更新提示。
8. 完成单元测试、生产构建、离线浏览器验收和文档 / 版本更新。

## 10. 最小回归测试

### 10.1 矩阵与资料保存

- code 列表恰好 676 项，包含 `AA`、`AZ`、`ZA`、`ZZ`，没有重复项。
- 联想词已有值正确落入对应格；空格为可编辑的空输入框。
- 新增、修改、清空三个动作一次保存后均正确反映到 IndexedDB、查询、导出和 BLD 悬停。
- 未修改时保存禁用；关闭或返回时只在 dirty 状态询问放弃。
- 批量中任一记录无效或事务失败时不产生部分写入。
- 公式浏览不渲染输入框；当前类型和 buffer 下有记录才显示勾。
- 修改 BLD 字母表后，公式勾选按新的可见 code 重排，但底层 `hardCode` 不变。
- 其他 buffer 的公式不误显示为当前 buffer 已覆盖。

### 10.2 现有功能回归

- 原有公式 / 联想词新增、编辑、即时查询、导入、导出和 quick-add 仍可使用。
- 关闭任一库后恢复键盘 / 蓝牙输入，不改变当前手动连接语义。
- BLD 推荐 code 与回放 code 的悬停继续读取最新内存资料，不在 hover 时访问 IndexedDB。

### 10.3 PWA 构建与离线

- `npm.cmd test` 全部通过。
- `npm.cmd run build` 成功，产物包含 manifest、Service Worker、注册脚本和安装图标。
- 生成的 precache 清单包含入口、CSS、所有 JS / Worker chunk、字体、图片与 wasm（如有）。
- `git diff --check` 通过。

浏览器验收必须使用生产 build + preview，而不是只在 Vite dev server 中观察：

1. 清空站点数据，在线首次打开并等待“离线资源已就绪”。
2. 确认 manifest 可安装、Service Worker 已 activated，页面已受根 scope 控制。
3. DevTools 切换 Offline，执行全新 reload、新标签打开和已安装 PWA 启动。
4. 断网状态依次验证 CFOP 打乱 / 计时 / 历史 / 回放、BLD 打乱与分析、
   设置、公式库、联想词库、浏览保存以及本地字体。
5. 在线部署新 build，确认只提示更新、不在计时或复原中自动刷新；玩家确认后才切换版本。
6. 有实体魔方时，在断网且页面已缓存的环境中手动验证 Web Bluetooth 连接与走步；
   该测试不改变浏览器本身的兼容性限制。

## 11. 最终验收

0.1.3 完成必须同时满足：

- 两个资料库都能从现有窗口进入 26×26 浏览视图。
- 联想词 676 格均可编辑，且只有点击“保存”才原子写入；保存失败不丢草稿、不部分覆盖。
- 公式矩阵只读，按棱 / 角、当前 buffer 和当前字母表准确显示 SVG 勾选。
- 第一次联网加载完成后，断网全新启动仍能加载应用并运行全部本地功能。
- 玩家能看见离线准备完成状态；新版本不会在进行中的还原里自动刷新。
- 现有用户数据、BLD 稳定目标、手动蓝牙连接与 0.1.2 资料库行为没有回归。

## 12. 实际完成记录

- 已将 `package.json` 与 lockfile 升级到 `0.1.3`，并更新 README、Changelog 与当前功能流程。
- 单元回归覆盖 676 个 code、公式可见覆盖映射，以及联想词原子替换与无效批次回滚。
- 生产构建已生成 manifest、Service Worker、安装图标及完整 precache；依赖审计为 0 个漏洞。
- 生产 preview 已验证公式只读矩阵、联想词编辑 / 保存 / 清空，以及停止服务器后的离线重载与
  BLD worker 启动。未使用实体蓝牙魔方，因此 Web Bluetooth 断网实机连接仍属于设备验收项。
