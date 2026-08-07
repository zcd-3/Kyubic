# Phase 4：设置、DNF 与 CFOP 局后分析

> v0.1 状态：已完成

## 目标

提供可持久化设置和完整的 CFOP 局后分析，同时保持玩家真实回放与求解器候选演示相互
独立。

## 已交付

- 应用内设置窗口与版本化 `localStorage` schema；
- CFOP 白底/黄底 checkbox，至少保留一种底色；
- inspection/solving 阶段 DNF；
- DNF 七阶段的 completed、incomplete、not-reached 语义；
- Cross/XCross Worker 求解和候选验证；
- 候选解独立 3D 演示与关键块 stickering；
- DeepSeek 本地 Vite 代理、比较提示词和结果持久化；
- 历史记录中已有 AI 结果的直接回显。

## 设置事务

设置窗口编辑草稿并暂停输入：

- 打开设置不重置当前局；
- 没有修改时 Save 禁用；
- Cancel 保留当前打乱；
- 只有修改并保存成功后，App 才更新设置、关闭复盘并 Reset。

## 分析输入边界

Cross/XCross 只读取：

```text
record.scramble + 候选底色 + analysis kind
```

它不读取玩家动作、阶段、用时或 DNF 结果。DeepSeek 比较才读取玩家实际序列、阶段与候选
方案。求解器演示使用独立 player，不改变真实回放 controller。

## 主要实现

- [`../../src/settings/appSettings.ts`](../../src/settings/appSettings.ts)
- [`../../src/settings/SettingsDialog.tsx`](../../src/settings/SettingsDialog.tsx)
- [`../../src/analysis/cubeSolverWorker.ts`](../../src/analysis/cubeSolverWorker.ts)
- [`../../src/replay/ReplayAnalysisPanel.tsx`](../../src/replay/ReplayAnalysisPanel.tsx)
- [`../../src/replay/analysisStickering.ts`](../../src/replay/analysisStickering.ts)
- [`../../server/deepseekProxy.ts`](../../server/deepseekProxy.ts)

Phase 5 复用设置、DNF、仓库和回放基础设施，开放 BLD 模式。
