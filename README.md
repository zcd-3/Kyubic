# Kyubey

Kyubey 是一个本地运行的 3×3 魔方计时、阶段分析与真实时间回放应用。项目使用
React、TypeScript、Vite 与 `cubing.js`，当前支持 CFOP 和 BLD（盲拧）两种复原模式；
记录保存在浏览器 IndexedDB，设置、当前模式、输入方式和历史组别保存在
`localStorage`。

当前版本为 **0.1.0**，Phase 1–6 的基本功能已经完成：

- CFOP：白底/黄底阶段检测、DNF、Cross/XCross 局后分析，以及可选的 DeepSeek AI
  复盘。
- BLD：固定朝向、棱/角 buffer、彳亍编码、筛选打乱、推荐 code、动态阶段判定、
  DNF 补全和逐阶段回放。
- 通用能力：键盘、调试按钮和 Moyu WeiLong V10 AI 蓝牙输入；历史记录、五个记录
  组别、连续开局与可拖动的真实时间轴。

详细的当前源码流程见 [`docs/feature-flows.md`](docs/feature-flows.md)。六个阶段的精简说明与
v0.1 总览统一收录在 [`docs/phases/`](docs/phases/README.md)。界面实现需遵守
[`docs/css-style-guide.md`](docs/css-style-guide.md)，版本内容见
[`CHANGELOG.md`](CHANGELOG.md)。

## 运行

```bash
npm install
npm run dev
```

生产构建与测试：

```bash
npm run build
npm test
```

## DeepSeek AI 分析

AI 分析只用于 CFOP 复盘。先复制 `.env.example` 为 `.env.local`，再填写：

```dotenv
DEEPSEEK_API_KEY=你的_API_Key
DEEPSEEK_MODEL=deepseek-v4-flash
DEEPSEEK_BASE_URL=https://api.deepseek.com
```

然后在应用设置中打开“启用 DeepSeek AI 分析”。修改 `.env.local` 后需要重启开发
服务器。不要提交包含真实 Key 的 `.env.local`；请求通过本地 Vite 代理发送，Key 不会
被打包进浏览器代码。

## 基本使用

1. 选择 CFOP 或 BLD，并选择键盘或蓝牙输入。
2. 生成随机打乱；CFOP 也可提交手动打乱，BLD 可选择“不筛选”“只练角”或“只练棱”。
3. 按顺序完成打乱。输入偏离目标时，Kyubey 会进入纠错状态并给出抵消动作。
4. 打乱状态核验通过后进入观察；第一转开始复原计时。
5. 魔方复原后自动保存记录，也可以在观察或复原期间标记 DNF。
6. 在复盘窗口播放、暂停、变速、逐动作或逐阶段跳转，并拖动时间轴查看任意时刻。

相邻动作事件间隔达到 600 ms 时，Kyubey 将这段“没有收到转动事件”的时间记为估算
停顿。它不是智能魔方直接测得的物理转速。

## BLD 使用与阶段判定

BLD 设置包含彳亍编码、棱 buffer、角 buffer，以及固定的朝上/朝前颜色。固定朝向是
打乱、蓝牙映射、编码、记录和回放共同使用的逻辑坐标，不只是 3D 相机方向。

生成打乱时显示的“推荐 code”只帮助玩家准备本局。它不会决定实际复原的阶段顺序、
阶段边界或阶段名称。实际阶段在本局结束时，根据玩家最终记录下来的动作序列重新分析：

```text
玩家实际动作
  -> 双转与蓝牙夹层动作规范化
  -> 从打乱状态逐动作重放 CubeState
  -> 比较相邻可信状态的棱块/角块变化
  -> 识别棱三循环、角三循环、翻棱/翻角或奇偶
  -> 用实际状态差分得到“棱XX”“角XX”或“奇偶”阶段
```

因此玩家采用与推荐 code 不同的执行顺序时，复盘仍以玩家实际完成的转换命名。分析器还会
归一化整体魔方朝向，避免蓝牙夹层动作组合造成的整体转体被误判为块变化。

DNF 时，最后一个可信边界之后无法识别的全部动作只生成一个“错误”阶段；剩余 code 从
最后可信 `CubeState` 重新推导，并标记为“推导补全”。已识别的绿色 code 来自玩家实际
完成的阶段，黄色 code 仅表示 DNF 后的状态补全。

BLD 阶段表与 CFOP 使用相同列：阶段、时间、累计、Inspect、Execute、步数、TPS 和状态。
其中 BLD 的 `Inspect` 是阶段内部的估算停顿，`Execute = 阶段时间 - Inspect`；正式观察
时间单独显示，不计入阶段 Inspect。

## 当前边界

- CFOP 与 BLD 可用；Roux 仍是禁用占位。
- BLD AI 分析仍是禁用占位，当前只提供阶段、code、时间和动作复盘。
- Cross/XCross 与 DeepSeek 分析只属于 CFOP，不读取 BLD 阶段结果。
- 记录与设置只保存在当前浏览器 profile，不提供云同步。
- 3D 魔方视角可用鼠标拖动，但相机操作不会产生复原动作。
