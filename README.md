# Cube Pulse

Cube Pulse 是一个本地运行的 3×3 魔方实时复原与回放演示。项目依据
[`docs/PLAN.md`](docs/PLAN.md) 实现，使用 React、TypeScript、Vite 与
`cubing.js`。记录与设置保存在浏览器本地；DeepSeek 分析通过本地
Vite 代理调用，不会把 API Key 打包进浏览器代码。

## 运行

```bash
npm install
npm run dev
```

如需启用 AI 分析，先复制 `.env.example` 为 `.env.local`，再填写：

```dotenv
DEEPSEEK_API_KEY=你的_API_Key
DEEPSEEK_MODEL=deepseek-v4-flash
DEEPSEEK_BASE_URL=https://api.deepseek.com
```

然后在应用设置中打开“启用 DeepSeek AI 分析”。修改 `.env.local` 后需
重启开发服务器。不要提交包含真实 Key 的 `.env.local`。

生产构建与测试：

```bash
npm run build
npm test
```

## 使用流程

1. 生成随机打乱，或输入一个仅包含 `U D L R F B` 的测试打乱。
2. 用键盘依次输入打乱；按住 `Shift` 输入逆时针，双层转动可用调试面板输入。
3. 打乱正确后进入观察阶段。
4. 第一转开始计时；魔方回到 solved 状态后自动生成本地记录并进入回放，也可用
   DNF 按钮强制结束。
5. 回放页支持播放/暂停、上一步、下一步、倍速、点击动作，以及用鼠标双向拖动时间轴。

回放按每一步的原始 `tMs` 重建真实节奏，并将真实时间映射到 cubing.js
动画时间；因此拖回过去、跨越停顿和从中间继续播放都能保持画面同步。
记录同时保留观察时长、复原总时长和逐步时间戳。相邻动作事件间隔达到
600ms 时，复盘会用黄色时间轴区段显示估算停顿；它表示“未收到转动事件”的
时间，不等同于智能魔方直接测得的物理转速。

## 当前范围

- 仅 CFOP 入口可用；Roux 与盲拧为禁用占位。
- 输入来源为键盘、调试按钮和受支持的蓝牙魔方。
- 记录与已生成的 AI 分析保存在浏览器 IndexedDB 中。
- 魔方视角可用鼠标拖动，但不会产生复原动作。
