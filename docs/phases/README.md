# Kyubey v0.1 阶段总览

Kyubey v0.1 已完成项目基本功能。Phase 1–6 不再作为待实施计划，而是作为当前源码的
阶段性设计记录：说明每一阶段解决了什么问题、形成了哪些稳定边界，以及最终由哪些模块
承接。

## v0.1 状态

- 版本：`0.1.0`
- 状态：基本功能完成
- 支持模式：CFOP、BLD
- 输入：键盘、调试按钮、Moyu WeiLong V10 AI 蓝牙魔方
- 数据：浏览器 IndexedDB 记录，`localStorage` 设置与偏好
- 回放：真实时间轴、动作/阶段跳转、停顿区间、倍速与拖动

## 六个阶段

| 阶段 | 核心交付 | 对应提交 | 状态 |
|---|---|---|---|
| [Phase 1](phase-1.md) | 实时会话、逻辑魔方、打乱纠错、计时和自定义回放 | `5c42e11` 基线 | 已完成 |
| [Phase 2](phase-2.md) | CFOP 七阶段、蓝牙 V10、逻辑动作规范化 | `1925e69` | 已完成 |
| [Phase 3](phase-3.md) | 连续会话、IndexedDB 历史、App Shell 与复盘子窗口 | `ef78039` | 已完成 |
| [Phase 4](phase-4.md) | 设置、DNF、Cross/XCross 与 DeepSeek CFOP 分析 | `6eddb05` | 已完成 |
| [Phase 5](phase-5.md) | BLD 固定朝向、筛选打乱、彳亍编码与记录 | `a786f01` | 已完成 |
| [Phase 6](phase-6.md) | 基于玩家实际序列的 BLD 动态阶段与 DNF 补全 | `82ae39e` | 已完成 |

## v0.1 完整链路

```mermaid
flowchart LR
    INPUT["键盘 / 蓝牙动作"]
    SESSION["SolveSessionController"]
    STATE["CubeStateTracker"]
    ANALYSIS["CFOP / BLD Analyzer"]
    RECORD["SolveRecord / IndexedDB"]
    REPLAY["ReplayController"]

    INPUT --> SESSION --> STATE --> ANALYSIS --> RECORD --> REPLAY
```

v0.1 的基本功能包括：

1. 随机或手动打乱、逐 token 校验、偏差纠错和最终 CubeState 核验；
2. 观察、复原、DNF、动作时间戳、停顿估算和结果记录；
3. CFOP 七阶段、白/黄底配置、Cross/XCross 和可选 AI 分析；
4. BLD 固定朝向、buffer、筛选打乱、推荐 code 和动态实际阶段；
5. 本地历史、五个组别、Current/Best Ao5/Ao12、删除与清空；
6. CFOP/BLD 共用的真实时间回放、阶段表、动作列表和时间轴。

## 稳定边界

- `CubeStateTracker` 负责同步逻辑状态，`CubingPlayerAdapter` 负责异步动画。
- 蓝牙原始动画动作与规范逻辑动作分开；记录和分析只消费最终逻辑序列。
- CFOP 与 BLD 使用各自的分析器和记录构建器，共享会话、仓库和回放基础设施。
- BLD 推荐 code 只用于辅助，不决定玩家实际阶段的边界、顺序或名称。
- 固定朝向是 BLD 的逻辑坐标，贯穿打乱、蓝牙、编码、记录和回放。
- 设置是事务式草稿；只有实际修改并保存成功后才重置会话。

## v0.1 范围外

以下能力不属于 v0.1 基本功能完成标准：

- Roux 阶段检测；
- BLD AI 实际请求与结果保存；
- 多盲、四盲、五盲；
- 账号、云同步和跨设备历史；
- Moyu WeiLong V10 AI 以外的蓝牙协议。

当前运行时细节见 [`../feature-flows.md`](../feature-flows.md)。
