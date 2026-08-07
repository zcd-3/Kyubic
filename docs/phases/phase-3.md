# Phase 3：连续会话、本地历史与应用外壳

> v0.1 状态：已完成

## 目标

把单局演示改造成可连续使用的本地应用：每局完成后立即准备下一局，同时在同一 App Shell
中保存、查看和删除历史记录。

## 已交付

- 会话状态收敛为 `ready | correcting | inspection | solving`；
- 打乱加载状态独立为 `generating | ready | error`；
- solved/DNF 后保存记录、重置 runtime 并生成下一条打乱；
- IndexedDB `LocalSolveRepository`；
- 常驻历史侧栏和非模态 Replay 子窗口；
- 完成后自动打开新记录，进入 inspection 时关闭旧复盘；
- 历史删除、分组清空和保存失败重试；
- Notion/Absolutely 风格的统一界面。

## 数据所有权

```text
LocalSolveRepository -> App.records -> HistorySidebar
                                  -> ReplayPage(selectedRecord)
SolveSessionController ----------> 下一局仍在底层运行
```

`App` 是历史数组、当前复盘记录和保存错误的 React 所有者。Controller 只生成记录并通过
回调报告结果，不直接管理历史 UI。

## v0.1 后续整合

Phase 5/6 在相同历史基础上增加：

- 1–5 组别及当前组别持久化；
- 记住复原方法和键盘/蓝牙输入；
- Current Ao5/Ao12 与所有连续窗口中的 Best；
- CFOP/BLD 混合记录的 method-aware 成绩显示。

## 主要实现

- [`../../src/app/App.tsx`](../../src/app/App.tsx)
- [`../../src/records/LocalSolveRepository.ts`](../../src/records/LocalSolveRepository.ts)
- [`../../src/history/HistorySidebar.tsx`](../../src/history/HistorySidebar.tsx)
- [`../../src/history/HistoryGroupRepository.ts`](../../src/history/HistoryGroupRepository.ts)
- [`../../src/history/historyAverages.ts`](../../src/history/historyAverages.ts)
- [`../../src/replay/ReplayPage.tsx`](../../src/replay/ReplayPage.tsx)

Phase 4 在这个应用外壳中加入设置、DNF 和 CFOP 局后分析。
