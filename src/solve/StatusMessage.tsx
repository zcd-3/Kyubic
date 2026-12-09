import type { SessionStatus } from "../types/session";

const STATUS_COPY: Record<SessionStatus, string> = {
  ready: "请按顺序完成打乱",
  correcting: "打乱有误，请按提示抵消",
  inspection: "观察中，第一转开始计时",
  solving: "复原中",
};

export function StatusMessage({
  status,
  manualKeyLabel,
  timerArmed,
}: {
  status: SessionStatus;
  manualKeyLabel: string | null;
  timerArmed: boolean;
}): React.JSX.Element {
  let message = STATUS_COPY[status];
  if (manualKeyLabel && status === "inspection") {
    message = timerArmed
      ? `松开 ${manualKeyLabel} 开始计时`
      : `观察中，长按 ${manualKeyLabel} 至数字变绿`;
  } else if (manualKeyLabel && status === "solving") {
    message = `复原中，按 ${manualKeyLabel} 停表`;
  }
  return <h1 className="status-message">{message}</h1>;
}
