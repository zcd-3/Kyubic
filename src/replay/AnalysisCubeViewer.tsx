import { useEffect, useRef, useState } from "react";
import type { AnalysisCandidate } from "../analysis/analysisTypes";
import {
  createAnalysisPlayerAdapter,
  type AnalysisPlaybackState,
  type AnalysisPlayerAdapter,
} from "./analysisPlayerAdapter";

const INITIAL_PLAYBACK_STATE: AnalysisPlaybackState = {
  currentStep: 0,
  totalSteps: 0,
  progress: 0,
  playing: false,
  ready: false,
};

export function AnalysisCubeViewer({
  candidate,
  playRequestId,
}: {
  candidate: AnalysisCandidate | null;
  playRequestId: number;
}): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const adapterRef = useRef<AnalysisPlayerAdapter | null>(null);
  const [playback, setPlayback] = useState<AnalysisPlaybackState>(
    INITIAL_PLAYBACK_STATE,
  );
  const [keyPiecesOnly, setKeyPiecesOnly] = useState(false);
  const solutionMoves = candidate?.solutionAlg
    .trim()
    .split(/\s+/)
    .filter(Boolean) ?? [];

  useEffect(() => {
    const adapter = createAnalysisPlayerAdapter();
    adapterRef.current = adapter;
    const unsubscribe = adapter.subscribe(setPlayback);
    if (containerRef.current) {
      adapter.mount(containerRef.current);
    }
    return () => {
      unsubscribe();
      adapterRef.current = null;
      adapter.destroy();
    };
  }, []);

  useEffect(() => {
    if (candidate) {
      adapterRef.current?.show(candidate, playRequestId > 0);
    }
  }, [candidate, playRequestId]);

  useEffect(() => {
    adapterRef.current?.setKeyPiecesOnly(keyPiecesOnly);
  }, [keyPiecesOnly]);

  return (
    <div className="analysis-cube-wrap">
      <label className="analysis-key-pieces-toggle">
        <input
          type="checkbox"
          role="switch"
          checked={keyPiecesOnly}
          disabled={!candidate}
          onChange={(event) =>
            setKeyPiecesOnly(event.currentTarget.checked)
          }
        />
        <span className="analysis-switch-track" aria-hidden="true" />
        <span>只看关键块</span>
      </label>
      <div className="analysis-cube" ref={containerRef} />
      {!candidate ? (
        <span>选择一个候选解以播放动画</span>
      ) : (
        <div className="analysis-playback-controls">
          <div
            className="analysis-solution-sequence"
            aria-label="最佳解序列"
          >
            {solutionMoves.map((move, index) => (
              <span
                key={`${index}-${move}`}
                className={
                  index < playback.currentStep
                    ? "is-completed"
                    : index === playback.currentStep
                      ? "is-current"
                      : ""
                }
              >
                {move}
              </span>
            ))}
          </div>
          <input
            type="range"
            min="0"
            max="1"
            step="0.001"
            value={playback.progress}
            disabled={!playback.ready}
            aria-label="解法播放进度"
            onChange={(event) =>
              adapterRef.current?.seekToProgress(
                Number(event.currentTarget.value),
              )
            }
          />
          <div className="analysis-step-controls">
            <button
              type="button"
              aria-label="解法上一步"
              title="上一步"
              disabled={
                !playback.ready || playback.progress <= 0
              }
              onClick={() => adapterRef.current?.previousStep()}
            >
              |◀
            </button>
            <span>
              {playback.currentStep}/{playback.totalSteps}
            </span>
            <button
              type="button"
              aria-label="解法下一步"
              title="下一步"
              disabled={
                !playback.ready ||
                playback.currentStep >= playback.totalSteps
              }
              onClick={() => adapterRef.current?.nextStep()}
            >
              ▶|
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
