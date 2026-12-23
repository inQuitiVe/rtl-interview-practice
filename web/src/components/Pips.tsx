/** A score out of 5 as five pips, rounded; its accessible name has the score itself. */
export function Pips({ value }: { value?: number }) {
  const label = value === undefined ? 'no score' : `${Number(value.toFixed(1))} of 5`;
  const filled = Math.round(value ?? 0);
  return (
    <span className="pips" role="img" aria-label={label} title={label}>
      {[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= filled ? 'on' : undefined} />)}
    </span>
  );
}
