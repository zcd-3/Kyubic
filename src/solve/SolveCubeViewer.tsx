import { useEffect, useRef } from "react";
import {
  createCubingPlayerAdapter,
  type LiveCubingPlayerAdapter,
} from "../cube/cubingPlayerAdapter";

interface SolveCubeViewerProps {
  onAdapter(adapter: LiveCubingPlayerAdapter | null): void;
}

export function SolveCubeViewer({
  onAdapter,
}: SolveCubeViewerProps): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const adapter = createCubingPlayerAdapter();
    if (containerRef.current) {
      adapter.mount(containerRef.current);
      onAdapter(adapter);
    }

    return () => {
      onAdapter(null);
      adapter.destroy();
    };
  }, [onAdapter]);

  return <div className="solve-cube" ref={containerRef} />;
}
