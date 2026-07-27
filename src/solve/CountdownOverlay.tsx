export function CountdownOverlay({
  value,
}: {
  value: number | null;
}): React.JSX.Element | null {
  if (value === null) {
    return null;
  }
  return (
    <div className="countdown-overlay" role="status" aria-live="assertive">
      <span>GET READY</span>
      <strong key={value}>{value}</strong>
    </div>
  );
}
