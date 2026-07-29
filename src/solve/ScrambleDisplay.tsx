import type { SolveSession } from "../types/session";

export function ScrambleDisplay({
  session,
}: {
  session: SolveSession;
}): React.JSX.Element {
  if (session.status === "correcting") {
    const tooLong = session.correctionMoves.length > 5;
    return (
      <div
        className="scramble-display correction-sequence"
        aria-label="抵消序列"
        aria-live="polite"
      >
        {tooLong
          ? <span>{session.errorMessage}</span>
          : session.correctionMoves.map((move, index) => (
              <span key={`${move}-${index}`}>{move}</span>
            ))}
      </div>
    );
  }

  if (session.scrambleLoadState === "generating") {
    return (
      <div className="scramble-state" aria-live="polite">
        正在生成打乱
      </div>
    );
  }

  if (
    session.status === "inspection" ||
    session.status === "solving" ||
    (session.scrambleTokens.length > 0 &&
      session.scrambleIndex >= session.scrambleTokens.length)
  ) {
    return <div className="scramble-state" aria-hidden="true" />;
  }

  return (
    <div className="scramble-display" aria-label="目标打乱">
      {session.scrambleTokens.map((token, index) => (
        <span
          key={`${token.notation}-${index}`}
          className={`token-${token.status}`}
        >
          {token.notation}
        </span>
      ))}
    </div>
  );
}
