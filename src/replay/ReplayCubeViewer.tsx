import { useEffect, useRef } from "react";
import {
  createCubingPlayerAdapter,
  type CubingPlayerAdapter,
} from "../cube/cubingPlayerAdapter";

export function ReplayCubeViewer({
  onAdapter,
}: {
  onAdapter(adapter: CubingPlayerAdapter): void;
}): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const adapter = createCubingPlayerAdapter();
    if (containerRef.current) {
      adapter.mount(containerRef.current);
      onAdapter(adapter);
    }
    return () => adapter.destroy();
  }, [onAdapter]);

  return <div className="replay-cube" ref={containerRef} />;
}
