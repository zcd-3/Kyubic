import {
  areSameBldPiece,
  CORNER_BUFFER_STICKERS,
  EDGE_BUFFER_STICKERS,
  type BldSettings,
} from "../bld/bldTypes";
import type { FormulaType } from "../bld/bldLibraryTypes";

export function getBldLibraryLetters(
  type: FormulaType,
  settings: BldSettings,
): string[] {
  const stickers: readonly string[] = type === "edge"
    ? EDGE_BUFFER_STICKERS
    : CORNER_BUFFER_STICKERS;
  const buffer = type === "edge"
    ? settings.edgeBuffer
    : settings.cornerBuffer;
  const letters: Readonly<Record<string, string>> = type === "edge"
    ? settings.letters.edges
    : settings.letters.corners;
  return stickers
    .filter((sticker) => !areSameBldPiece(sticker, buffer))
    .map((sticker) => letters[sticker])
    .sort();
}

export function getLibraryCodes(letters: readonly string[]): string[] {
  return letters.flatMap((row) =>
    letters
      .filter((column) => column !== row)
      .map((column) => `${column}${row}`)
  );
}

export function LibraryCompletionProgress({
  completed,
  total,
}: {
  completed: number;
  total: number;
}): React.JSX.Element {
  const percentage = total === 0 ? 0 : Math.round(completed / total * 100);
  return (
    <div className="library-completion">
      <span>完成度</span>
      <progress
        aria-label={`完成度 ${percentage}%`}
        max={total}
        value={completed}
      />
      <strong>{percentage}%</strong>
    </div>
  );
}

export function LibraryBrowseTable({
  label,
  letters,
  renderCell,
}: {
  label: string;
  letters: readonly string[];
  renderCell(code: string): React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="library-browse-table-wrap">
      <table className="library-browse-table" aria-label={label}>
        <thead>
          <tr>
            <th className="library-browse-corner" aria-hidden="true" />
            {letters.map((letter) => (
              <th key={letter} scope="col">{letter}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {letters.map((row) => (
            <tr key={row}>
              <th scope="row">{row}</th>
              {letters.map((column) => {
                const code = `${column}${row}`;
                const diagonal = row === column;
                return (
                  <td
                    key={code}
                    className={diagonal ? "is-diagonal" : undefined}
                    aria-label={diagonal ? `${code} 无效组合` : undefined}
                  >
                    {diagonal ? null : renderCell(code)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
