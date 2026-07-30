export function DnfButton({
  onDnf,
}: {
  onDnf(): void;
}): React.JSX.Element {
  return (
    <button className="dnf-button" type="button" onClick={onDnf}>
      DNF
    </button>
  );
}
