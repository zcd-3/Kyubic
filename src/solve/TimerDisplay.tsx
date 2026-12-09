import { useEffect, useState } from "react";
import type { SolveSession } from "../types/session";
import { formatTime } from "../replay/replayUtils";
import type { ManualTimerKeyState } from "./useManualTimerKey";

export function TimerDisplay({
  session,
  keyState = null,
}: {
  session: SolveSession;
  keyState?: ManualTimerKeyState;
}): React.JSX.Element {
  const [nowMs, setNowMs] = useState(() => performance.now());
  const inspecting = session.status === "inspection" ||
    (session.status === "correcting" && session.inspectionStartedAt !== null);
  const running = inspecting || session.status === "solving";

  useEffect(() => {
    if (!running) {
      return;
    }

    let frameId = 0;
    const frame = (): void => {
      setNowMs(performance.now());
      frameId = requestAnimationFrame(frame);
    };
    frameId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(frameId);
  }, [running]);

  let valueMs = 0;
  let label = "等待开始";

  if (inspecting) {
    valueMs = Math.max(nowMs - (session.inspectionStartedAt ?? nowMs), 0);
    label = "观察时间";
  } else if (session.status === "solving") {
    valueMs =
      Math.max(nowMs - (session.solveStartedAt ?? nowMs), 0) +
      (session.method === "bld" ? session.inspectionMs : 0);
    label = session.method === "bld" ? "总时间" : "复原时间";
  }

  return (
    <div className="timer-display" aria-live="off" data-key-state={keyState ?? undefined}>
      <span>{label}</span>
      <strong>{formatTime(valueMs)}</strong>
    </div>
  );
}
