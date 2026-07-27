import { useEffect, useState } from "react";
import type { SolveSession } from "../types/session";

export function TimerDisplay({
  session,
}: {
  session: SolveSession;
}): React.JSX.Element {
  const [nowMs, setNowMs] = useState(() => performance.now());

  useEffect(() => {
    if (!["inspection", "solving"].includes(session.status)) {
      return;
    }

    let frameId = 0;
    const frame = (): void => {
      setNowMs(performance.now());
      frameId = requestAnimationFrame(frame);
    };
    frameId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(frameId);
  }, [session.status]);

  let valueMs = 0;
  let label = "等待开始";

  if (session.status === "inspection") {
    valueMs = Math.max(nowMs - (session.inspectionStartedAt ?? nowMs), 0);
    label = "观察时间";
  } else if (session.status === "solving") {
    valueMs = Math.max(nowMs - (session.solveStartedAt ?? nowMs), 0);
    label = "复原时间";
  } else if (session.status === "finished") {
    valueMs = session.durationMs;
    label = "最终成绩";
  }

  return (
    <div className="timer-display" aria-live="off">
      <span>{label}</span>
      <strong>{(valueMs / 1000).toFixed(2)}</strong>
      <small>SECONDS</small>
    </div>
  );
}
