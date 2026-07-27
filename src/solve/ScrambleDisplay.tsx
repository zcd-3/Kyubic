import type { SolveSession } from "../types/session";

export function ScrambleDisplay({
  session,
}: {
  session: SolveSession;
}): React.JSX.Element {
  if (session.status === "correcting") {
    const tooLong = session.correctionMoves.length > 5;
    return (
      <section className="scramble-display correction-display">
        <span className="scramble-label">CORRECTION REQUIRED</span>
        {tooLong ? (
          <p>{session.errorMessage}</p>
        ) : (
          <div className="correction-sequence">
            {session.correctionMoves.map((move, index) => (
              <strong key={`${move}-${index}`}>{move}</strong>
            ))}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="scramble-display">
      <span className="scramble-label">TARGET SCRAMBLE</span>
      <div className="scramble-tokens">
        {session.scrambleTokens.length === 0 ? (
          <em>等待生成打乱</em>
        ) : (
          session.scrambleTokens.map((token, index) => (
            <span
              key={`${token.notation}-${index}`}
              className={`token-${token.status}`}
            >
              {token.notation}
            </span>
          ))
        )}
      </div>
    </section>
  );
}
