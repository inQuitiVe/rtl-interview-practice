export function LintWarnings({ warnings }: { warnings: string[] }) {
  if (warnings.length === 0) return <p className="muted">Verilator lint: no warnings.</p>;
  return (
    <div>
      <h3>Verilator lint warnings</h3>
      <ul className="lint">
        {warnings.map((w, i) => (
          <li key={i}>
            <code>{w}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}
