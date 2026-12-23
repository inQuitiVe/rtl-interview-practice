import type { Standing } from '../../../shared/types.ts';
import { standingLabel } from '../lib/standing.ts';

const GLYPHS: Record<Standing, string> = { unplaced: '', placed: '✓', gold: '★', hot: '!' };

/** A cell in miniature: the look a problem's cell has on the die, for tables and headings. */
export function StandingMark({ standing }: { standing: Standing }) {
  const label = standingLabel(standing);
  return <span className={`standing ${standing}`} role="img" aria-label={label} title={label}>{GLYPHS[standing]}</span>;
}
