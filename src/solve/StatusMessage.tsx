import type { SessionStatus } from "../types/session";

const STATUS_COPY: Record<
  SessionStatus,
  { eyebrow: string; title: string }
> = {
  ready: { eyebrow: "SESSION READY", title: "生成打乱并开始" },
  scrambling: { eyebrow: "SCRAMBLE INPUT", title: "请按顺序完成打乱" },
  correcting: { eyebrow: "CORRECTION", title: "打乱有误，请按提示抵消" },
  countdown: { eyebrow: "GET READY", title: "准备观察" },
  inspection: { eyebrow: "INSPECTION", title: "观察中，第一转开始计时" },
  solving: { eyebrow: "SOLVING", title: "复原中" },
  finished: { eyebrow: "SOLVED", title: "复原完成" },
};

export function StatusMessage({
  status,
}: {
  status: SessionStatus;
}): React.JSX.Element {
  const copy = STATUS_COPY[status];
  return (
    <div className="status-message">
      <span>{copy.eyebrow}</span>
      <h1>{copy.title}</h1>
    </div>
  );
}
