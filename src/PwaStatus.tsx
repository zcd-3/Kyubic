import { useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

export function PwaStatus({
  canUpdate,
}: {
  canUpdate: boolean;
}): React.JSX.Element | null {
  const [error, setError] = useState<string | null>(null);
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError() {
      setError("离线资源准备失败，本次仍可继续在线使用");
    },
  });

  if (needRefresh) {
    return (
      <div className="pwa-status" role="status">
        <span>{canUpdate ? "新版本可用" : "完成当前操作后可更新"}</span>
        <button type="button" onClick={() => setNeedRefresh(false)}>稍后</button>
        <button
          type="button"
          className="is-primary"
          disabled={!canUpdate}
          onClick={() => {
            void updateServiceWorker(true).catch(() => {
              setNeedRefresh(false);
              setError("无法更新到新版本");
            });
          }}
        >
          更新
        </button>
      </div>
    );
  }

  if (offlineReady) {
    return (
      <div className="pwa-status" role="status">
        <span>离线资源已就绪</span>
        <button type="button" onClick={() => setOfflineReady(false)}>知道了</button>
      </div>
    );
  }

  if (error) {
    return (
      <div className="pwa-status is-error" role="alert">
        <span>{error}</span>
        <button type="button" onClick={() => setError(null)}>关闭</button>
      </div>
    );
  }

  return null;
}
