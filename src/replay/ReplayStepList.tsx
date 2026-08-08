import { formatBldCodeUnitLabel } from "../bld/bldCodeUnits";
import type { BldLetterScheme } from "../bld/bldTypes";
import type { SolveRecord } from "../types/records";
import type {
  ReplayController,
  ReplayState,
} from "./replayController";
import {
  formatTime,
  formatTps,
  getReplayCumulativeTimeMs,
} from "./replayUtils";
import { isDnf } from "../records/solveResult";

export function ReplayStepList({
  record,
  state,
  controller,
  bldLetters,
}: {
  record: SolveRecord;
  state: ReplayState;
  controller: ReplayController;
  bldLetters?: BldLetterScheme;
}): React.JSX.Element {
  return (
    <div className="cfop-table-wrap">
      <table className="cfop-table">
        <thead>
          <tr>
            <th scope="col">阶段</th>
            <th scope="col">时间</th>
            <th scope="col">累计</th>
            <th scope="col">Inspect</th>
            <th scope="col">Execute</th>
            <th scope="col">步数</th>
            <th scope="col">TPS</th>
            <th scope="col">状态</th>
          </tr>
        </thead>
        <tbody>
          <tr className="is-summary">
            <th scope="row">总计</th>
            <td>
              {isDnf(record) ? "DNF" : `${formatTime(record.durationMs)}s`}
            </td>
            <td>
              {formatTime(
                getReplayCumulativeTimeMs(record, record.durationMs),
              )}s
            </td>
            <td>{formatTime(record.totalInspectMs)}s</td>
            <td>{formatTime(record.totalExecuteMs)}s</td>
            <td>{record.moves.length}</td>
            <td>
              {formatTps(record.moves.length, record.durationMs)}
            </td>
            <td>—</td>
          </tr>
          {record.method === "bld" && (
            <tr className="is-observation">
              <th scope="row">观察</th>
              <td>{formatTime(record.inspectionMs)}s</td>
              <td>
                {formatTime(getReplayCumulativeTimeMs(record, 0))}s
              </td>
              <td />
              <td />
              <td />
              <td />
              <td />
            </tr>
          )}
          {record.steps.map((step, index) => ({ step, index }))
            .filter(
              ({ step }) =>
                isDnf(record) || step.kind !== "bld-error",
            )
            .map(({ step, index }) => {
            const active = state.currentStepIndex === index;
            const codeUnit = record.bld?.progress.units.find(
              (unit) => unit.stepId === step.id,
            );
            const label = codeUnit && bldLetters
              ? formatBldCodeUnitLabel(codeUnit, bldLetters)
              : step.label;
            const completed =
              !step.skipped &&
              step.completion !== "incomplete" &&
              !active &&
              state.currentTimeMs >= step.endMs;
            const statusLabel = step.skipped
              ? "跳过"
              : step.kind === "bld-error"
                ? "错误"
              : active
                ? "当前"
                : step.completion === "incomplete"
                  ? "等待"
                : completed
                  ? "完成"
                  : "等待";
            return (
              <tr
                key={step.id}
                className={[
                  active ? "is-current" : "",
                  completed ? "is-completed" : "",
                  step.skipped ? "is-skipped" : "",
                  step.kind === "bld-error" ? "is-error" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <th scope="row">
                  <button
                    type="button"
                    disabled={step.skipped}
                    onClick={() => {
                      controller.seekToStep(step.id);
                    }}
                  >
                    {label}
                  </button>
                </th>
                <td>
                  {step.skipped
                    ? "—"
                    : `${formatTime(step.durationMs)}s`}
                </td>
                <td>
                  {step.skipped
                    ? "—"
                    : `${formatTime(
                        getReplayCumulativeTimeMs(record, step.endMs),
                      )}s`}
                </td>
                <td>
                  {step.skipped
                    ? "—"
                    : `${formatTime(step.inspectMs)}s`}
                </td>
                <td>
                  {step.skipped
                    ? "—"
                    : `${formatTime(step.executeMs)}s`}
                </td>
                <td>{step.moveCount}</td>
                <td>{formatTps(step.moveCount, step.durationMs)}</td>
                <td>{statusLabel}</td>
              </tr>
            );
            })}
        </tbody>
      </table>
    </div>
  );
}
