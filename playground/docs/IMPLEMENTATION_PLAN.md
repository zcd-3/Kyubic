# Cubeast 最新复原本地播放器：Codex 实现指导方案

> 本文件直接作为 Codex 的开发任务说明使用。  
> 目标：使用 **Vite + TypeScript + cubing.js** 实现一个本地前端。程序启动后默认从 Cubeast API 获取最新一条复原记录，也允许按 solve ID 加载指定记录，并严格按照原始时间戳播放完整 3D 复原过程。

---

## 1. 最终目标

实现一个本地运行的魔方复盘页面：

1. 从本地配置文件读取 Cubeast 邮箱和密码。
2. 自动调用 Cubeast 登录接口获得 JWT。
3. 只获取日期最新的一条复原记录。
4. 使用该记录的 ID 获取 extended 详情。
5. 从 extended JSON 中读取：
   - 打乱公式；
   - 总复原转动序列；
   - 每一步转动的累计时间戳；
   - 分阶段的 `steps`；
   - 总时长；
   - 总观察时长；
   - 总执行时长；
   - TPS；
   - 观察时间。
6. 使用 cubing.js 按打乱公式初始化 3D 魔方。
7. 按 API 中的真实转动时间戳播放完整复原。
8. 支持：
   - 播放；
   - 暂停；
   - 上一步；
   - 下一步；
   - 进度条双向拖动及实时回看；
   - 0.25×、0.5×、1×、2×、4×；
   - 当前转动高亮；
   - 已完成转动与未完成转动样式；
   - 每个复原阶段的跳转按钮；
   - 点击阶段按钮后跳到该阶段开始前。
9. 页面显示：
   - 总时长；
   - 总观察时长；
   - 总执行时长；
   - TPS；
   - 观察时间。
10. 打乱公式只用于初始化 3D 魔方，当前页面不要求单独显示打乱公式文本。
11. 当前不制作登录页面。
12. 当前不制作记录列表；默认复盘最新记录，也可输入 solve ID 加载指定记录。
13. 最新记录模式显示实际加载记录的 ID。

---

## 2. 技术栈

只使用：

- Vite
- TypeScript
- 原生 HTML
- 原生 CSS
- 原生 DOM API
- 原生 `fetch`
- cubing.js
- Vitest

不要使用：

- React
- Vue
- Svelte
- Next.js
- Express
- FastAPI
- Redux
- UI 组件库
- 数据库

初始化项目：

```bash
npm create vite@latest cube-replay -- --template vanilla-ts
cd cube-replay
npm install
npm install cubing
npm install -D vitest
```

---

## 3. 推荐目录结构

```text
cube-replay/
├─ index.html
├─ README.md
├─ package.json
├─ tsconfig.json
├─ vite.config.ts
├─ docs/
│  └─ IMPLEMENTATION_PLAN.md
├─ src/
│  ├─ main.ts
│  ├─ style.css
│  ├─ config.example.ts
│  ├─ config.local.ts
│  ├─ api/
│  │  ├─ cubeastClient.ts
│  │  └─ cubeastTypes.ts
│  ├─ domain/
│  │  ├─ replayTypes.ts
│  │  ├─ normalizeSolve.ts
│  │  ├─ parseRecordedMoves.ts
│  │  ├─ stepMapping.ts
│  │  └─ timeline.ts
│  ├─ player/
│  │  ├─ cubePlayer.ts
│  │  └─ replayController.ts
│  ├─ ui/
│  │  ├─ renderApp.ts
│  │  ├─ renderMetrics.ts
│  │  ├─ renderStepButtons.ts
│  │  ├─ renderMoveSequence.ts
│  │  └─ renderControls.ts
│  └─ tests/
│     ├─ parseRecordedMoves.test.ts
│     ├─ normalizeSolve.test.ts
│     ├─ stepMapping.test.ts
│     └─ timeline.test.ts
└─ .gitignore
```

---

## 4. 本地账号配置

当前不实现登录页面。

创建：

```ts
// src/config.example.ts

export interface CubeastConfig {
  email: string;
  password: string;
}

export const CUBEAST_CONFIG: CubeastConfig = {
  email: "your-email@example.com",
  password: "your-password",
};
```

复制为：

```text
src/config.local.ts
```

然后由用户手动填写：

```ts
// src/config.local.ts

import type { CubeastConfig } from "./config.example";

export const CUBEAST_CONFIG: CubeastConfig = {
  email: "实际邮箱",
  password: "实际密码",
};
```

`.gitignore` 必须包含：

```gitignore
src/config.local.ts
```

注意：

- `config.local.ts` 只适用于本地测试。
- 不得提交到 Git。
- 不得在控制台打印邮箱、密码或完整 JWT。
- JWT 只保存在页面内存中。
- 不使用 localStorage 保存账号或 token。

---

## 5. Vite API 代理

Cubeast API 根地址：

```text
https://api.cubeast.com:443/api
```

浏览器业务代码统一请求：

```text
/cubeast-api
```

`vite.config.ts`：

```ts
import { defineConfig } from "vite";

export default defineConfig({
  server: {
    proxy: {
      "/cubeast-api": {
        target: "https://api.cubeast.com",
        changeOrigin: true,
        secure: true,
        rewrite: (path) =>
          path.replace(/^\/cubeast-api/, "/api"),
      },
    },
  },
});
```

组件和业务模块中不得硬编码完整 Cubeast 域名。

---

## 6. API 调用流程

API 调用固定为以下顺序：

```text
登录
  ↓
获取最新一条 solve
  ↓
取得 solve id
  ↓
获取该 solve 的 extended 详情
  ↓
标准化数据
  ↓
创建播放器
```

### 6.1 登录

```http
POST {{url}}/security/login HTTP/1.1
Content-Type: application/json

{
  "email": "配置文件中的邮箱",
  "password": "配置文件中的密码"
}
```

从响应中读取：

```ts
response.token
```

后续请求使用：

```http
JWT: Bearer <token>
```

不要改成：

```http
Authorization: Bearer <token>
```

### 6.2 获取最新一条 solve

必须使用以下查询：

```http
# Get the latest solve
# @name index
GET {{url}}/solves?per_page=1&sort=date&sort_direction=desc HTTP/1.1
JWT: Bearer {{login.response.body.$.token}}
```

本地代码对应：

```ts
GET /cubeast-api/solves?per_page=1&sort=date&sort_direction=desc
```

Cubeast 当前生产接口返回分页对象：

```ts
{
  content: [
    {
      id: "solve-id",
    },
  ],
  meta: {},
}
```

为兼容旧响应，客户端同时接受裸数组。必须检查：

- `content` 是否为数组，或响应本身是否为数组；
- solve 数组是否为空；
- 第一项是否存在字符串 `id`。

### 6.3 获取最新 solve 的 extended 详情

必须使用：

```http
# Show details of the first solve, this time include more detailed information
GET {{url}}/solves/{{index.response.body.$.[0].id}}?view=extended HTTP/1.1
JWT: Bearer {{login.response.body.$.token}}
```

本地代码对应：

```ts
GET /cubeast-api/solves/{solveId}?view=extended
```

---

## 7. API 客户端实现

`src/api/cubeastClient.ts`：

```ts
const API_BASE = "/cubeast-api";

export async function login(
  email: string,
  password: string,
): Promise<string>;

export async function getLatestSolveSummary(
  token: string,
): Promise<unknown>;

export async function getExtendedSolve(
  token: string,
  solveId: string,
): Promise<unknown>;

export async function getLatestExtendedSolve(
  email: string,
  password: string,
): Promise<unknown>;
```

统一请求函数：

```ts
async function cubeastFetch(
  path: string,
  init: RequestInit = {},
): Promise<unknown> {
  const response = await fetch(`${API_BASE}${path}`, init);

  let body: unknown = null;

  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    throw new Error(
      `Cubeast API 请求失败：${response.status}`,
    );
  }

  return body;
}
```

获取最新详情的完整流程：

```ts
export async function getLatestExtendedSolve(
  email: string,
  password: string,
): Promise<unknown> {
  const token = await login(email, password);

  const listRaw = await cubeastFetch(
    "/solves?per_page=1&sort=date&sort_direction=desc",
    {
      headers: {
        JWT: `Bearer ${token}`,
      },
    },
  );

  if (!Array.isArray(listRaw) || listRaw.length === 0) {
    throw new Error("Cubeast 没有返回复原记录");
  }

  const first = listRaw[0];

  if (
    !first ||
    typeof first !== "object" ||
    typeof (first as Record<string, unknown>).id !== "string"
  ) {
    throw new Error("最新复原记录缺少 id");
  }

  const solveId =
    (first as Record<string, unknown>).id as string;

  return cubeastFetch(
    `/solves/${encodeURIComponent(solveId)}?view=extended`,
    {
      headers: {
        JWT: `Bearer ${token}`,
      },
    },
  );
}
```

---

## 8. extended JSON 关键结构参考

实际响应的关键部分如下。

```json
{
  "id": "d0f10fc2-4d78-494a-9e6b-d2cd55bd4363",
  "analysis": {
    "steps": [
      {
        "time": 3181,
        "skipped": false,
        "has_turns": true,
        "execution_time": 3181,
        "recorded_moves": "z2[0] F'[0] L2[279] D'[1616] L[2356] F'[2466] L'[2572] R[3181]",
        "cumulative_time": 3181,
        "recognition_time": 0,
        "turns_per_second": 2.2
      }
    ],
    "solving_time": 26375,
    "recorded_moves": "z2[0] F'[0] L2[279] D'[1616] ... R'[26375] x[26375]",
    "turns_per_second": 1.82,
    "total_execution_time": 13501,
    "total_recognition_time": 12874
  },
  "inspection_time": 5819,
  "scramble": {
    "scramble": "U F R B U2 F R2 L U R' B' R2 U R2 D2 B2 D B2 R2 F2 L2"
  },
  "solution": "F'[0] R[104] R[279] ... L'[26375]",
  "time": 26375,
  "timer_time": 26375,
  "turns_per_second": 1.82
}
```

### 8.1 主要数据来源

完整 3D 播放优先使用：

```ts
analysis.recorded_moves
```

原因：

- 它包含完整真实转动顺序；
- 它包含转体，例如 `x`、`y`、`z`；
- 它包含 M、E、S 等中层转动；
- 它已经把某些连续动作合并，例如 `R2`；
- 它与 `analysis.steps` 的累计时间对应。

备用来源：

```ts
solution
```

只有 `analysis.recorded_moves` 不存在或为空时，才使用 `solution`。

不要把各个 step 的 `recorded_moves` 直接拼起来作为完整播放源，因为跨 step 边界可能存在动作合并差异。

例如示例数据中：

```text
step 1 末尾：R[3181]
step 2 开头：R[3262]
```

而总序列中可能已经归并为：

```text
R2[3262]
```

因此总播放必须优先采用：

```ts
analysis.recorded_moves
```

### 8.2 打乱来源

```ts
scramble.scramble
```

例如：

```text
U F R B U2 F R2 L U R' B' R2 U R2 D2 B2 D B2 R2 F2 L2
```

打乱公式用于：

```ts
experimentalSetupAlg
```

当前页面不要求把打乱公式作为单独的文本字段显示。

### 8.3 页面显示指标

页面指标来源如下：

| 页面字段 | JSON 来源 |
|---|---|
| 总时长 | `analysis.solving_time`，备用 `time` 或 `timer_time` |
| 总观察时长 | `analysis.total_recognition_time` |
| 总执行时长 | `analysis.total_execution_time` |
| TPS | `analysis.turns_per_second`，备用顶层 `turns_per_second` |
| 观察时间 | 顶层 `inspection_time` |

全部时间字段的单位为毫秒，页面显示时转换为秒：

```ts
function formatMilliseconds(value: number): string {
  return `${(value / 1000).toFixed(3)} s`;
}
```

TPS：

```ts
function formatTps(value: number): string {
  return value.toFixed(2);
}
```

---

## 9. 前端领域类型

`src/domain/replayTypes.ts`：

```ts
export interface TimedMove {
  index: number;
  notation: string;

  /**
   * 该转动完成时，相对于正式复原开始的累计毫秒数。
   */
  timestampMs: number;
}

export interface ReplayStep {
  index: number;
  label: string;

  skipped: boolean;
  hasTurns: boolean;

  startTimeMs: number;
  endTimeMs: number;

  totalTimeMs: number;
  recognitionTimeMs: number;
  executionTimeMs: number;
  turnsPerSecond: number;

  recordedMoves: string;
}

export interface ReplayMetrics {
  solvingTimeMs: number;
  totalRecognitionTimeMs: number;
  totalExecutionTimeMs: number;
  inspectionTimeMs: number;
  turnsPerSecond: number;
}

export interface ReplayData {
  id: string;
  scramble: string;
  moves: TimedMove[];
  moveAlg: string;
  steps: ReplayStep[];
  metrics: ReplayMetrics;
}

export type PlaybackSpeed =
  | 0.25
  | 0.5
  | 1
  | 2
  | 4;
```

---

## 10. 解析带时间戳的转动序列

输入格式：

```text
z2[0] F'[0] L2[279] D'[1616] R2[3262] M[25966] x[26375]
```

每个 token 的形式：

```text
<魔方转动>[<累计毫秒时间>]
```

### 10.1 解析函数

`src/domain/parseRecordedMoves.ts`：

```ts
import type { TimedMove } from "./replayTypes";

const TIMED_MOVE_PATTERN = /^(.+)\[(\d+)]$/;

export function parseRecordedMoves(
  value: string,
): TimedMove[] {
  const tokens = value
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  return tokens.map((token, index) => {
    const match = TIMED_MOVE_PATTERN.exec(token);

    if (!match) {
      throw new Error(
        `无法解析第 ${index + 1} 个转动：${token}`,
      );
    }

    const notation = normalizeNotation(match[1]);
    const timestampMs = Number(match[2]);

    if (!Number.isFinite(timestampMs)) {
      throw new Error(
        `第 ${index + 1} 个转动时间戳无效`,
      );
    }

    return {
      index,
      notation,
      timestampMs,
    };
  });
}
```

### 10.2 保留转动记号

Cubeast 可能返回：

```text
B2'
R2'
U2'
```

虽然 180° 转动的最终状态相同，但 `2` 后面的 `'` 会影响动画转动方向。当前使用的 cubing.js 能直接解析该写法，因此不得删除。

保持原样：

```ts
export function normalizeNotation(
  notation: string,
): string {
  return notation;
}
```

必须保留：

```text
B2'
R2'
U2'
x
x'
x2
y
z2
M
M'
M2
```

### 10.3 校验

```ts
export function validateTimedMoves(
  moves: TimedMove[],
): void {
  if (moves.length === 0) {
    throw new Error("复原记录中没有可播放的转动");
  }

  for (let index = 0; index < moves.length; index += 1) {
    const move = moves[index];

    if (
      !Number.isFinite(move.timestampMs) ||
      move.timestampMs < 0
    ) {
      throw new Error(
        `第 ${index + 1} 个转动的时间戳无效`,
      );
    }

    if (
      index > 0 &&
      move.timestampMs <
        moves[index - 1].timestampMs
    ) {
      throw new Error(
        "转动时间戳不是单调递增",
      );
    }
  }
}
```

允许多个转动拥有相同时间戳，例如：

```text
z2[0] F'[0]
```

以及：

```text
R'[26375] x[26375]
```

---

## 11. steps 阶段映射

`analysis.steps` 可能有两种长度：

### 11.1 九阶段结构

当：

```ts
steps.length === 9
```

标签固定为：

```ts
const NINE_STEP_LABELS = [
  "Cross",
  "F2L 1",
  "F2L 2",
  "F2L 3",
  "F2L 4",
  "OLL 1",
  "OLL 2",
  "PLL 1",
  "PLL 2",
];
```

含义：

```text
Cross                 1 段
4 个 F2L Pair         4 段
OLL                    2 段
PLL                    2 段
总计                   9 段
```

某些阶段可能：

```json
{
  "time": 0,
  "skipped": true,
  "has_turns": false,
  "recorded_moves": "",
  "cumulative_time": 26375
}
```

这些阶段仍保留按钮，但按钮需要显示：

```text
OLL 2（跳过）
```

并添加 `disabled` 或 `skipped` 样式。

推荐行为：

- `skipped === true` 时按钮不可播放该阶段；
- 仍可显示该阶段标签；
- 不参与当前活动阶段高亮；
- 不改变其他阶段时间边界。

### 11.2 七阶段结构

当：

```ts
steps.length === 7
```

标签固定为：

```ts
const SEVEN_STEP_LABELS = [
  "Cross",
  "F2L 1",
  "F2L 2",
  "F2L 3",
  "F2L 4",
  "OLL",
  "PLL",
];
```

含义：

```text
Cross                 1 段
4 个 F2L Pair         4 段
OLL                    1 段
PLL                    1 段
总计                   7 段
```

### 11.3 其他长度

如果 step 数量不是 7 或 9：

```ts
Step 1
Step 2
Step 3
...
```

不得因为未知长度导致整个页面无法播放。

### 11.4 step 开始和结束时间

每个 step 的：

```ts
endTimeMs = step.cumulative_time
```

开始时间：

```ts
startTimeMs =
  index === 0
    ? 0
    : steps[index - 1].cumulative_time;
```

注意：

- 跳过阶段的 `startTimeMs` 和 `endTimeMs` 可能相同；
- 不得人为增加持续时间；
- 阶段按钮跳转目标是 `startTimeMs`；
- 用户点击按钮后，3D 魔方应处于该阶段开始之前的状态。

### 11.5 step 标准化函数

`src/domain/stepMapping.ts`：

```ts
export function normalizeSteps(
  value: unknown,
): ReplayStep[];
```

基础逻辑：

```ts
export function getStepLabels(
  count: number,
): string[] {
  if (count === 9) {
    return [
      "Cross",
      "F2L 1",
      "F2L 2",
      "F2L 3",
      "F2L 4",
      "OLL 1",
      "OLL 2",
      "PLL 1",
      "PLL 2",
    ];
  }

  if (count === 7) {
    return [
      "Cross",
      "F2L 1",
      "F2L 2",
      "F2L 3",
      "F2L 4",
      "OLL",
      "PLL",
    ];
  }

  return Array.from(
    { length: count },
    (_, index) => `Step ${index + 1}`,
  );
}
```

---

## 12. extended 数据标准化

`src/domain/normalizeSolve.ts`：

```ts
export function normalizeExtendedSolve(
  raw: unknown,
): ReplayData;
```

### 12.1 必须读取的字段

```ts
id
analysis.recorded_moves
analysis.steps
analysis.solving_time
analysis.total_recognition_time
analysis.total_execution_time
analysis.turns_per_second
inspection_time
scramble.scramble
solution
time
timer_time
turns_per_second
```

### 12.2 完整序列选择

```ts
const recordedMovesSource =
  nonEmptyString(analysis.recorded_moves)
    ? analysis.recorded_moves
    : solution;
```

如果两者都没有：

```text
该复原没有可播放的时间戳序列
```

### 12.3 总时长选择

优先级：

```ts
analysis.solving_time
time
timer_time
最后一个 move.timestampMs
```

最终还需要校验：

```ts
Math.abs(
  metrics.solvingTimeMs -
  moves.at(-1)!.timestampMs
)
```

允许小范围差异。

如果差异明显：

- 页面仍可播放；
- 以最后一个转动时间戳作为播放时间轴结束；
- 在控制台输出不包含敏感信息的 warning。

### 12.4 返回的 moveAlg

```ts
const moveAlg = moves
  .map((move) => move.notation)
  .join(" ");
```

这个字符串传给 cubing.js。

---

## 13. 页面结构

`index.html` 保留一个根节点：

```html
<div id="app"></div>
```

由 `renderApp.ts` 生成：

```html
<main class="app-shell">
  <header class="page-header">
    <h1>Cube Replay</h1>
    <div id="load-status"></div>
  </header>

  <section id="metrics-panel"></section>

  <section class="player-section">
    <div id="cube-player"></div>
  </section>

  <section id="step-buttons"></section>

  <section id="current-state"></section>

  <section id="controls"></section>

  <section id="timeline-panel"></section>

  <section id="move-sequence"></section>

  <section id="error-panel"></section>
</main>
```

---

## 14. 页面指标显示

页面上显示五个指标卡：

```text
总时长
总观察时长
总执行时长
TPS
观察时间
```

示例：

```text
总时长       26.375 s
总观察时长   12.874 s
总执行时长   13.501 s
TPS          1.82
观察时间      5.819 s
```

不要显示：

- 邮箱；
- 密码；
- token；
- user_id；
- device_id；
- session_id。

打乱公式当前不作为页面指标展示。

---

## 15. cubing.js 3D 播放器

使用：

```ts
import { TwistyPlayer } from "cubing/twisty";
```

创建：

```ts
const player = new TwistyPlayer({
  puzzle: "3x3x3",
  experimentalSetupAlg: replay.scramble,
  alg: replay.moveAlg,
  controlPanel: "none",
});
```

插入：

```ts
document
  .querySelector("#cube-player")
  ?.appendChild(player);
```

播放器只负责：

- 显示打乱后的初始状态；
- 根据内部 timestamp 渲染中间状态；
- 显示完整复原的 3D 动画。

播放器不负责：

- 真实时间计时；
- 自定义倍速；
- step 跳转逻辑；
- 前后步逻辑；
- 页面高亮逻辑。

不要使用：

```ts
player.play();
```

不要使用：

```ts
player.tempoScale = 2;
```

真实播放必须由自定义时间轴驱动。

---

## 16. 真实时间轴要求

API 转动格式：

```text
R[15231]
```

表示：

```text
R 在真实复原时间 15231ms 时完成
```

### 16.1 关键原则

1× 播放必须满足：

```text
页面墙钟经过 1 秒
=
复原记录时间推进 1 秒
```

2×：

```text
页面墙钟经过 1 秒
=
复原记录时间推进 2 秒
```

0.5×：

```text
页面墙钟经过 1 秒
=
复原记录时间推进 0.5 秒
```

必须保留：

- 手部停顿；
- 观察停顿；
- F2L pair 之间的停顿；
- OLL/PLL 识别停顿；
- 同一步内部的真实时间差。

---

## 17. 不得把停顿变成慢动作转动

假设：

```text
R[100]
U[900]
```

禁止把 `U` 从 100ms 一直缓慢转到 900ms。

应该表现为：

```text
0ms～100ms       R 完成
100ms～约720ms   保持魔方静止
约720ms～900ms   U 完成动画
```

因此，每个转动使用固定的短视觉动画窗口。为提高可见帧数，当前实现使用 180ms；如果相邻动作间隔不足 180ms，则仍以真实间隔为上限。

默认：

```ts
const DEFAULT_VISUAL_TURN_DURATION_MS = 180;
```

对于第 i 个 move：

```ts
const previousTimestampMs =
  index === 0
    ? 0
    : moves[index - 1].timestampMs;

const availableDurationMs =
  move.timestampMs - previousTimestampMs;

const visualDurationMs = Math.min(
  DEFAULT_VISUAL_TURN_DURATION_MS,
  Math.max(availableDurationMs, 0),
);

const visualStartMs =
  move.timestampMs - visualDurationMs;

const visualEndMs =
  move.timestampMs;
```

时间区间解释：

```text
previousTimestampMs → visualStartMs
保持上一状态

visualStartMs → visualEndMs
播放当前 move 的 3D 动画
```

---

## 18. 零时间与重复时间戳

示例：

```text
z2[0] F'[0]
```

以及：

```text
R'[26375] x[26375]
```

处理规则：

- 允许相同时间戳；
- 不得报错；
- 相同时间戳的转动没有可分配的真实动画时长；
- 到达该时间时，立即应用这些转动；
- 不人为增加总时长；
- 不把 0ms 转动安排到负时间；
- 页面初始化到 `0ms` 时，应显示所有 `timestampMs === 0` 的转动已经完成后的状态。

这会使第一个 0ms 转动不能完整显示动画，但能保证：

- 总时长不被改变；
- 真实时间轴不被伪造；
- 魔方状态正确。

---

## 19. cubing.js 内部时间段

等待 indexer：

```ts
const indexer =
  await player.experimentalModel.indexer.get();
```

每个 move 的 cubing.js 内部时间：

```ts
const cubingStartMs = Number(
  indexer.indexToMoveStartTimestamp(index),
);

const cubingDurationMs = Number(
  indexer.moveDuration(index),
);

const cubingEndMs =
  cubingStartMs + cubingDurationMs;
```

定义：

```ts
export interface ReplaySegment {
  moveIndex: number;
  notation: string;

  realVisualStartMs: number;
  realEndMs: number;

  cubingStartMs: number;
  cubingEndMs: number;
}
```

---

## 20. 构建时间段

`src/domain/timeline.ts`：

```ts
export function buildReplaySegments(
  moves: TimedMove[],
  indexer: {
    indexToMoveStartTimestamp(index: number): number;
    moveDuration(index: number): number;
  },
  visualTurnDurationMs = 180,
): ReplaySegment[];
```

参考实现：

```ts
export function buildReplaySegments(
  moves: TimedMove[],
  indexer: {
    indexToMoveStartTimestamp(index: number): number;
    moveDuration(index: number): number;
  },
  visualTurnDurationMs = 180,
): ReplaySegment[] {
  return moves.map((move, index) => {
    const previousTimestampMs =
      index === 0
        ? 0
        : moves[index - 1].timestampMs;

    const availableDurationMs =
      move.timestampMs - previousTimestampMs;

    const realVisualDurationMs = Math.min(
      visualTurnDurationMs,
      Math.max(availableDurationMs, 0),
    );

    const cubingStartMs = Number(
      indexer.indexToMoveStartTimestamp(index),
    );

    const cubingDurationMs = Number(
      indexer.moveDuration(index),
    );

    return {
      moveIndex: index,
      notation: move.notation,
      realVisualStartMs:
        move.timestampMs - realVisualDurationMs,
      realEndMs: move.timestampMs,
      cubingStartMs,
      cubingEndMs:
        cubingStartMs + cubingDurationMs,
    };
  });
}
```

---

## 21. 真实时间映射到 cubing.js 时间

实现：

```ts
export function realTimeToCubingTime(
  realTimeMs: number,
  segments: ReplaySegment[],
): number;
```

必须支持：

- 停顿；
- 转动动画窗口；
- 0ms move；
- 重复时间戳；
- 最终完成状态。

参考逻辑：

```ts
export function realTimeToCubingTime(
  realTimeMs: number,
  segments: ReplaySegment[],
): number {
  if (segments.length === 0) {
    return 0;
  }

  let lastCompletedCubingTimeMs = 0;

  for (const segment of segments) {
    if (segment.realEndMs === 0) {
      if (realTimeMs >= 0) {
        lastCompletedCubingTimeMs =
          segment.cubingEndMs;
        continue;
      }
    }

    if (realTimeMs < segment.realVisualStartMs) {
      return lastCompletedCubingTimeMs;
    }

    if (realTimeMs < segment.realEndMs) {
      const realDurationMs =
        segment.realEndMs -
        segment.realVisualStartMs;

      if (realDurationMs <= 0) {
        return segment.cubingEndMs;
      }

      const progress =
        (realTimeMs -
          segment.realVisualStartMs) /
        realDurationMs;

      return (
        segment.cubingStartMs +
        progress *
          (
            segment.cubingEndMs -
            segment.cubingStartMs
          )
      );
    }

    lastCompletedCubingTimeMs =
      segment.cubingEndMs;
  }

  return lastCompletedCubingTimeMs;
}
```

需要为重复时间戳编写测试，确保多个相同 timestamp 的 move 会全部完成。

---

## 22. 播放控制器

`src/player/replayController.ts`：

```ts
export type ReplayStatus =
  | "idle"
  | "playing"
  | "paused"
  | "finished";
```

状态：

```ts
interface ReplayControllerState {
  status: ReplayStatus;
  realTimeMs: number;
  speed: PlaybackSpeed;
}
```

内部变量：

```ts
let animationFrameId: number | null = null;
let lastFrameTimeMs: number | null = null;
```

### 22.1 每帧更新

```ts
function frame(nowMs: number): void {
  if (lastFrameTimeMs === null) {
    lastFrameTimeMs = nowMs;
  }

  const wallClockDeltaMs =
    nowMs - lastFrameTimeMs;

  lastFrameTimeMs = nowMs;

  const nextRealTimeMs = Math.min(
    state.realTimeMs +
      wallClockDeltaMs * state.speed,
    totalTimeMs,
  );

  seekToRealTime(nextRealTimeMs);

  if (nextRealTimeMs >= totalTimeMs) {
    stopAnimationFrame();
    state.status = "finished";
    renderPlaybackState();
    return;
  }

  animationFrameId =
    requestAnimationFrame(frame);
}
```

### 22.2 seek

所有跳转统一调用：

```ts
function seekToRealTime(
  targetRealTimeMs: number,
): void {
  const clampedTimeMs = Math.min(
    Math.max(targetRealTimeMs, 0),
    totalTimeMs,
  );

  state.realTimeMs = clampedTimeMs;

  const cubingTimeMs =
    realTimeToCubingTime(
      clampedTimeMs,
      segments,
    );

  player.timestamp = cubingTimeMs;

  renderPlaybackState();
}
```

禁止让多个地方直接修改 `player.timestamp`。

### 22.3 播放

```ts
function play(): void {
  if (state.status === "playing") {
    return;
  }

  if (state.realTimeMs >= totalTimeMs) {
    seekToRealTime(0);
  }

  player.pause();

  state.status = "playing";
  lastFrameTimeMs = null;

  animationFrameId =
    requestAnimationFrame(frame);

  renderPlaybackState();
}
```

### 22.4 暂停

```ts
function pause(): void {
  stopAnimationFrame();
  lastFrameTimeMs = null;

  state.status = "paused";

  renderPlaybackState();
}
```

### 22.5 内部重置

控制器可保留内部重置能力，但当前界面不显示“重播”按钮。用户在播放结束后再次点击播放时，从 0ms 开始。

### 22.6 切换倍速

```ts
function setSpeed(
  speed: PlaybackSpeed,
): void {
  state.speed = speed;
  renderPlaybackState();
}
```

切换倍速时：

- 不重置播放位置；
- 不产生时间跳变；
- 下一帧使用新倍速。

---

## 23. 前后步控制

### 23.1 下一步

寻找：

```ts
move.timestampMs > currentRealTimeMs + 1
```

跳转到该 move 的：

```ts
timestampMs
```

### 23.2 上一步

规则：

1. 如果当前时间恰好位于某一步完成时间，跳到上一个 move 的时间。
2. 如果位于两个 move 之间，跳到最近一个已经完成的 move。
3. 如果已经在最前面，跳到 0。

使用：

```ts
const EPSILON_MS = 1;
```

所有前后步操作都先暂停播放。

---

## 24. 阶段按钮

页面生成：

```text
[Cross]
[F2L 1]
[F2L 2]
[F2L 3]
[F2L 4]
[OLL 1]
[OLL 2]
[PLL 1]
[PLL 2]
```

或者七阶段：

```text
[Cross]
[F2L 1]
[F2L 2]
[F2L 3]
[F2L 4]
[OLL]
[PLL]
```

### 24.1 点击行为

点击正常阶段按钮：

```ts
pause();
seekToRealTime(step.startTimeMs);
```

要求：

- 3D 魔方跳到该阶段开始前；
- 进度条同步；
- 当前时间同步；
- 转动序列高亮同步；
- 当前阶段按钮同步高亮。

### 24.2 skipped 阶段

显示：

```text
OLL 2（跳过）
```

按钮添加：

```html
disabled
```

样式：

```css
.step-button.is-skipped {
  opacity: 0.45;
  cursor: not-allowed;
}
```

---

## 25. 当前阶段判定

正常 step 的时间范围：

```ts
startTimeMs <= currentTimeMs < endTimeMs
```

如果某个 step：

```ts
skipped === true
```

则不作为 active step。

播放结束时：

- 最后一个未跳过阶段保持 completed；
- 不需要 active 阶段。

---

## 26. 转动序列显示与高亮

转动序列以进度条上方的一行横向滚动字符串显示，不再渲染完整的可点击按钮列表。

要求：

- 当前转动固定在可视区域中央附近并高亮；
- 左侧显示前几个转动，右侧显示后几个转动；
- 当前转动变化时，字符串平滑横向滚动；
- 拖动时间轴时关闭滚动缓动，使正向和反向回看立即跟手；
- 容器使用边缘渐隐，只暴露当前位置附近的一小段序列；
- `R2'`、`B2'` 等记号必须完整显示。

---

## 27. 当前播放信息

页面显示：

```text
F2L 2
4.820 s / 26.375 s
18 / 49 步
```

停顿区间不显示“当前状态：停顿”，保持显示当前阶段、时间和完成步数。

当完成时：

```text
播放完成
```

---

## 28. 真实时间进度条

```html
<input
  id="timeline-slider"
  type="range"
  min="0"
  max="26375"
  step="1"
/>
```

进度条值必须是：

```ts
realTimeMs
```

不能使用 cubing.js 内部时间。

拖动时：

```ts
const targetTimeMs = Number(slider.value);
pause();
seekToRealTime(targetTimeMs);
```

必须先保存拖动目标值，再执行 `pause()`，避免暂停渲染把滑块覆盖回旧值。

交互要求：

- 鼠标按下时暂停；
- 拖动过程中持续 seek；
- 向左拖动时 3D 魔方实时回退；
- 松开后停留在目标位置；
- 拖动期间滑块和局部转动字符串均立即跟手。

---

## 29. 启动流程

`src/main.ts`：

```ts
import "./style.css";
import { CUBEAST_CONFIG } from "./config.local";
import { getLatestExtendedSolve } from "./api/cubeastClient";
import { normalizeExtendedSolve } from "./domain/normalizeSolve";
import { createCubePlayer } from "./player/cubePlayer";
import { createReplayController } from "./player/replayController";
import { renderAppShell } from "./ui/renderApp";

async function bootstrap(): Promise<void> {
  renderAppShell();

  try {
    setLoadingMessage("正在登录 Cubeast…");

    const raw = await getLatestExtendedSolve(
      CUBEAST_CONFIG.email,
      CUBEAST_CONFIG.password,
    );

    setLoadingMessage("正在解析最新复原…");

    const replay = normalizeExtendedSolve(raw);

    setLoadingMessage("正在创建 3D 播放器…");

    const player = await createCubePlayer(replay);

    const controller =
      await createReplayController(
        player,
        replay,
      );

    renderReplayPage(
      replay,
      controller,
    );

    setLoadingMessage("");
  } catch (error) {
    renderFatalError(error);
  }
}

void bootstrap();
```

---

## 30. 加载和错误状态

需要显示：

```text
正在登录 Cubeast…
正在获取最新复原…
正在解析复原数据…
正在初始化 3D 魔方…
```

至少处理：

- 配置文件邮箱为空；
- 配置文件密码为空；
- 登录失败；
- token 缺失；
- 最新 solve 列表为空；
- 最新 solve 缺少 id；
- extended 请求失败；
- scramble 缺失；
- analysis 缺失；
- recorded_moves 和 solution 都缺失；
- 时间戳解析失败；
- 时间戳倒序；
- cubing.js 无法解析 move notation；
- 页面关闭时仍存在 animation frame。

错误需要显示在页面中，不只输出到 console。

---

## 31. 样式要求

页面布局建议：

```text
标题

记录来源：最新记录 / 按 ID 查找
最新记录 ID 或 solve ID 输入框

指标卡区域
总时长 | 总观察时长 | 总执行时长 | TPS | 观察时间

3D 魔方

阶段按钮

当前步骤与时间

局部滚动转动字符串

真实时间进度条

图标形式：上一步 | 播放/暂停 | 下一步

倍速
```

播放器尺寸：

```css
#cube-player twisty-player {
  width: min(100%, 360px);
  height: 310px;
}
```

转动序列需要：

- 单行显示；
- 当前 move 明显高亮；
- 当前位置前后保留若干 move；
- 随当前 move 平滑横向滚动；
- 拖动时间轴时取消缓动。

---

## 32. 单元测试

### 32.1 recorded_moves 解析

输入：

```text
z2[0] F'[0] L2[279] B2'[11338] x[26375]
```

验证：

```ts
[
  { notation: "z2", timestampMs: 0 },
  { notation: "F'", timestampMs: 0 },
  { notation: "L2", timestampMs: 279 },
  { notation: "B2'", timestampMs: 11338 },
  { notation: "x", timestampMs: 26375 },
]
```

### 32.2 九阶段标签

输入：

```ts
new Array(9)
```

输出：

```text
Cross
F2L 1
F2L 2
F2L 3
F2L 4
OLL 1
OLL 2
PLL 1
PLL 2
```

### 32.3 七阶段标签

输入：

```ts
new Array(7)
```

输出：

```text
Cross
F2L 1
F2L 2
F2L 3
F2L 4
OLL
PLL
```

### 32.4 step 起止时间

输入 cumulative times：

```ts
3181
8364
11527
16520
23279
26375
26375
26375
26375
```

验证：

```text
Cross       0 → 3181
F2L 1    3181 → 8364
F2L 2    8364 → 11527
F2L 3   11527 → 16520
F2L 4   16520 → 23279
OLL 1   23279 → 26375
OLL 2   26375 → 26375 skipped
PLL 1   26375 → 26375 skipped
PLL 2   26375 → 26375 skipped
```

### 32.5 停顿测试

输入：

```ts
const moves = [
  { index: 0, notation: "R", timestampMs: 100 },
  { index: 1, notation: "U", timestampMs: 900 },
];
```

验证：

- R 在 100ms 完成；
- 100ms 到 800ms 保持静止；
- U 只在最后约 100ms 内转动；
- U 不会持续 800ms 缓慢旋转。

### 32.6 重复时间戳

输入：

```ts
const moves = [
  { index: 0, notation: "z2", timestampMs: 0 },
  { index: 1, notation: "F'", timestampMs: 0 },
  { index: 2, notation: "R'", timestampMs: 1000 },
  { index: 3, notation: "x", timestampMs: 1000 },
];
```

验证：

- 0ms 时 `z2` 和 `F'` 都已完成；
- 1000ms 时 `R'` 和 `x` 都已完成；
- 总时间没有被人为增加。

---

## 33. 手工验收标准

必须全部满足：

1. `npm run dev` 能启动页面。
2. 页面自动使用配置文件账号登录。
3. 请求参数包含：

```text
per_page=1
sort=date
sort_direction=desc
```

4. 默认只获取并复盘最新一条 solve，也能按用户输入的 ID 获取指定 solve。
5. 能正确获取 extended 详情。
6. 能读取 `scramble.scramble`。
7. 能读取 `analysis.recorded_moves`。
8. 能完整保留并播放 `B2'`、`R2'` 等带方向的 180° 转动。
9. 3D 魔方初始状态正确。
10. 完整复原结束后魔方状态正确。
11. 1× 总播放墙钟时间接近原始 solve 时间。
12. 2× 总播放墙钟时间约为 1× 的一半。
13. 0.5× 总播放墙钟时间约为 1× 的两倍。
14. 长停顿保持为静止，不是慢动作转动。
15. 总时长显示正确。
16. 总观察时长显示正确。
17. 总执行时长显示正确。
18. TPS 显示正确。
19. 观察时间显示正确。
20. 9 段 steps 映射正确。
21. 7 段 steps 映射正确。
22. skipped step 样式正确。
23. 点击正常 step 后跳到该 step 开始前。
24. 当前 step 按钮能高亮。
25. 当前 move 在局部滚动字符串中居中高亮。
26. 局部转动字符串能随当前 move 平滑滚动。
27. 上一步正常。
28. 下一步正常。
29. 向左或向右拖动进度条后 3D 状态正确并实时跟手。
30. 界面不显示重播按钮，播放结束后再次播放可从头开始。
31. 切换倍速时播放位置不跳变。
32. 页面不显示账号、密码或 token。
33. 页面卸载时 animation frame 被取消。
34. `npm run build` 通过。
35. 单元测试通过。

---

## 34. Codex 实现顺序

严格按以下顺序实现。

### 阶段 1：创建项目

- 创建 Vite vanilla TypeScript 项目；
- 安装 cubing.js；
- 安装 Vitest；
- 创建目录结构；
- 创建 `config.example.ts`；
- 创建 `.gitignore`。

### 阶段 2：API

- 配置 Vite proxy；
- 实现自动登录；
- 实现最新 solve 请求；
- 实现 extended 请求；
- 添加请求错误显示。

### 阶段 3：数据解析

- 定义领域类型；
- 解析 `analysis.recorded_moves`；
- 完整保留 `B2'` 等带方向的 180° 转动；
- 解析 metrics；
- 解析 scramble；
- 解析 7/9 steps；
- 编写测试。

### 阶段 4：静态页面

- 渲染指标卡；
- 渲染 3D 播放器；
- 渲染阶段按钮；
- 渲染局部滚动 move 字符串；
- 暂不自动播放。

### 阶段 5：真实时间映射

- 等待 cubing.js indexer；
- 构建 ReplaySegment；
- 实现真实时间映射；
- 处理停顿；
- 处理 0ms move；
- 处理重复时间戳；
- 编写 timeline 测试。

### 阶段 6：播放控制

- 播放；
- 暂停；
- 倍速；
- 可双向拖动的真实时间进度条；
- 上一步；
- 下一步。

### 阶段 7：高亮和跳转

- 当前 move 居中高亮；
- 局部 move 字符串平滑滚动；
- 当前 step 高亮；
- 点击 step 跳到阶段开始前；
- 拖动时 move 字符串即时跟手。

### 阶段 8：验收

- 运行测试；
- 运行 build；
- 使用真实 Cubeast 数据手工验收；
- 修复浏览器控制台错误；
- 检查账号信息没有被输出。

---

## 35. Codex 编码约束

1. 不使用 React。
2. 不添加当前任务未要求的框架。
3. 不制作登录页面。
4. 不制作 solve 列表。
5. 默认只请求最新一条 solve；仅在用户主动输入 solve ID 时请求指定记录，不制作记录列表。
6. API 参数必须使用：

```text
per_page=1&sort=date&sort_direction=desc
```

7. API 原始数据只能在 normalize 层处理。
8. 播放器模块只能接收标准化后的 `ReplayData`。
9. 不允许使用 `any`，API 边界使用 `unknown`。
10. 不直接使用 cubing.js 自带播放时间轴。
11. 不用 `tempoScale` 实现倍速。
12. 所有播放位置变化都调用统一 `seekToRealTime()`。
13. 不得把停顿映射为缓慢转动。
14. 不得人为延长重复时间戳。
15. stage 按钮跳转到阶段开始时间。
16. step 长度必须兼容 7、9 和未知数量。
17. `analysis.recorded_moves` 优先于 `solution`。
18. 不通过各 step 的字符串拼接生成总序列。
19. 配置文件不得提交 Git。
20. 每完成一个阶段先运行测试和 build。
21. 不在代码中打印敏感信息。
22. 页面销毁时取消 `requestAnimationFrame`。
23. 不增加本文件未要求的功能。
24. 不得删除 `R2'`、`B2'`、`M2'` 等 180° 转动的 `'`。
25. 停顿区间不得重复向 cubing.js 提交相同 timestamp。
26. 3D timestamp 每帧更新，普通 DOM 播放信息限制为约 30fps。

---

## 36. 当前实现补充

以下内容记录在实现过程中根据真实 Cubeast API 和交互反馈确认的调整；与前文旧示例冲突时，以本节及已修订章节为准。

1. 最新 solve 接口实际返回 `{ content, meta }`，客户端同时兼容旧的裸数组格式。
2. 顶部提供“最新记录”和“按 ID 查找”两种模式。
3. 最新记录模式显示实际返回的 solve ID；按 ID 模式通过输入框加载指定 extended 记录。
4. 3D 播放器尺寸缩小至约原设计的一半。
5. 用户界面不提供重播按钮；上一步、播放/暂停、下一步使用图标按钮。
6. 时间轴支持鼠标双向拖动，拖动时可实时向前或向后查看 3D 状态。
7. 转动序列改为进度条上方的局部滚动字符串，当前 move 居中高亮。
8. `2'` 记号完整保留，当前 cubing.js 已确认可解析。
9. 默认视觉转动窗口调整为 180ms，并继续受相邻真实时间戳间隔限制。
10. 停顿期间跳过重复的 cubing timestamp 写入；普通界面信息约以 30fps 刷新，以降低主线程负担。
11. 关闭 cubing.js 的 hint facelets，减少额外绘制并改善画面清晰度。
