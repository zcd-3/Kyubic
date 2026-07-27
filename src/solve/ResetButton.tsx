export function ResetButton({
  onReset,
}: {
  onReset(): void;
}): React.JSX.Element {
  return (
    <button className="reset-button" type="button" onClick={onReset}>
      <span>↺</span>
      Reset
    </button>
  );
}
