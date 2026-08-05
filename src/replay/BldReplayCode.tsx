import type { BldSolveRecord } from "../types/records";

export function BldReplayCode({
  record,
}: {
  record: BldSolveRecord;
}): React.JSX.Element {
  const units = record.bld.progress.units;
  return (
    <section className="replay-bld-codes" aria-label="盲拧复原编码">
      <div className="replay-bld-code-group">
        <h3>生成 code</h3>
        <dl className="bld-solving-code replay-bld-code">
          <div>
            <dt>棱编码</dt>
            <dd>{record.bld.solveCode.display.edges}</dd>
          </div>
          <div>
            <dt>角编码</dt>
            <dd>{record.bld.solveCode.display.corners}</dd>
          </div>
        </dl>
      </div>

      <div className="replay-bld-code-group">
        <h3>玩家复原 code</h3>
        {units.length > 0 ? (
          <div className="bld-code-units">
            {units.map((unit) => {
              const status =
                unit.source === "player" ? "已完成" : "推导补全";
              return (
                <span
                  key={unit.id}
                  className={`bld-code-unit is-${unit.source}`}
                  aria-label={`${unit.label}，${status}`}
                  title={status}
                >
                  <strong>{unit.label}</strong>
                  <small>{status}</small>
                </span>
              );
            })}
          </div>
        ) : (
          <p className="bld-code-empty">没有可显示的复原 code</p>
        )}
        <label className="bld-player-sequence">
          <span>玩家复原序列</span>
          <textarea
            className="bld-player-sequence-text"
            readOnly
            spellCheck={false}
            aria-label="玩家复原序列"
            value={record.solutionAlg}
            placeholder="没有记录到复原动作"
          />
        </label>
        <div className="bld-code-legend" aria-label="复原 code 图例">
          <span className="is-player">绿色：玩家已完成</span>
          <span className="is-inferred">黄色：DNF 后推导补全</span>
        </div>
      </div>
    </section>
  );
}
