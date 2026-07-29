import type { SessionStatus } from "../types/session";

const STATUS_COPY: Record<SessionStatus, string> = {
  ready: "请按顺序完成打乱",
  correcting: "打乱有误，请按提示抵消",
  inspection: "观察中，第一转开始计时",
  solving: "复原中",
};

export function StatusMessage({
  status,
}: {
  status: SessionStatus;
}): React.JSX.Element {
  return <h1 className="status-message">{STATUS_COPY[status]}</h1>;
}
