// Manual browser fixture, served by Vite dev; excluded from the production entry.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "../../src/app/App";
import { ReplayPage } from "../../src/replay/ReplayPage";
import { APP_SETTINGS_STORAGE_KEY, DEFAULT_APP_SETTINGS } from "../../src/settings/appSettings";
import type { SolveRecord, SolveStep, SolveStepId } from "../../src/types/records";
import "../../src/styles/global.css";

function step(id: SolveStepId, startMs: number, endMs: number, index: number): SolveStep {
  return { id, label: id, startMs, endMs, durationMs: endMs - startMs,
    inspectMs: 0, executeMs: endMs - startMs, startMoveIndex: index,
    endMoveIndex: index, moveCount: 1, skipped: false };
}

const original: SolveRecord = {
  id: "same-record", method: "cfop", analysisVersion: 2,
  input: { mode: "keyboard", source: "keyboard", timingSource: "host", droppedPacketCount: 0 },
  scramble: "R", solutionAlg: "R' U", inspectionMs: 0, durationMs: 1000,
  pauseDurationMs: 0, pauseThresholdMs: 600, totalInspectMs: 0,
  totalExecuteMs: 1000, totalSessionMs: 1000, timingEstimateVersion: 1,
  moves: [{ index: 0, move: "R'", tMs: 0 }, { index: 1, move: "U", tMs: 1000 }],
  pauses: [], steps: [step("cross", 0, 700, 0), step("pll", 700, 1000, 1)],
  diagnostics: [], completedAt: "2026-10-03T00:00:00Z",
  detectedCfopCrossColor: "white", cfopFrameId: "white-cross",
};

let failuresRemaining = 0;
const originalPut = IDBObjectStore.prototype.put;
IDBObjectStore.prototype.put = function (...args) {
  if (this.name === "solve-records" && failuresRemaining > 0) {
    failuresRemaining -= 1;
    throw new Error("Injected record save failure");
  }
  return originalPut.apply(this, args);
};

function Fixture() {
  const [record, setRecord] = useState(original);
  const [mode, setMode] = useState("replay");
  return <>
    <div style={{ position: "fixed", top: 0, left: 0, zIndex: 10000, background: "white", color: "black" }}>
      <button onClick={() => setRecord({ ...original, steps: [step("cross", 0, 500, 0), step("f2l-1", 500, 1000, 1)] })}>更新同 ID 阶段</button>
      <button onClick={() => setRecord((current) => ({ ...structuredClone(current), diagnostics: ["metadata-only-update"] }))}>仅替换元数据</button>
      <button onClick={() => {
        const settings = structuredClone(DEFAULT_APP_SETTINGS);
        settings.display.manualScrambleButton = true;
        localStorage.setItem(APP_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
        failuresRemaining = 2;
        setMode("app");
      }}>准备保存失败验证</button>
    </div>
    {mode === "replay"
      ? <ReplayPage record={record} settings={DEFAULT_APP_SETTINGS} onClose={() => {}} />
      : <App />}
  </>;
}

createRoot(document.getElementById("root")!).render(<Fixture />);
