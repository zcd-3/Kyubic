import type { BldSolveCode } from "../bld/bldTypes";
import type { BldRecommendedCodeCloseTime } from "../settings/appSettings";
import type { SolveSession } from "../types/session";

export function shouldShowBldRecommendedCode(
  session: SolveSession,
  closeTime: BldRecommendedCodeCloseTime,
): boolean {
  if (session.method !== "bld" || !session.bld?.solveCode) {
    return false;
  }
  switch (closeTime) {
    case "scramble-complete":
      return session.scrambleIndex < session.scrambleTokens.length;
    case "inspection-complete":
      return session.status !== "solving";
    case "never":
      return true;
  }
}

export function BldRecommendedCode({
  code,
}: {
  code: BldSolveCode;
}): React.JSX.Element {
  return (
    <section className="bld-recommended-code" aria-label="推荐 code">
      <strong>推荐 code</strong>
      <dl className="bld-solving-code">
        <div>
          <dt>棱编码</dt>
          <dd>{code.display.edges}</dd>
        </div>
        <div>
          <dt>角编码</dt>
          <dd>{code.display.corners}</dd>
        </div>
      </dl>
    </section>
  );
}
