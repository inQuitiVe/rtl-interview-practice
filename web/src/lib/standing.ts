import type { Difficulty, ProblemSummary, Standing } from '../../../shared/types.ts';

const LABELS: Record<Standing, string> = { unplaced: 'not placed', placed: 'placed', gold: 'gold', hot: 'hot' };
export const standingLabel = (s: Standing): string => LABELS[s];

/** Placed as a count means placed or gold; a hot cell is not placed. */
const isPlaced = (p: ProblemSummary): boolean => p.standing === 'placed' || p.standing === 'gold';

export interface ProgressCounts {
  total: number; placed: number; gold: number; hot: number;
  byDifficulty: Record<Difficulty, { placed: number; total: number }>;
}

export function progressCounts(problems: ProblemSummary[]): ProgressCounts {
  const count = (list: ProblemSummary[]) => ({ placed: list.filter(isPlaced).length, total: list.length });
  const of = (d: Difficulty) => count(problems.filter((p) => p.meta.difficulty === d));
  return {
    ...count(problems),
    gold: problems.filter((p) => p.standing === 'gold').length,
    hot: problems.filter((p) => p.standing === 'hot').length,
    byDifficulty: { easy: of('easy'), medium: of('medium'), hard: of('hard') },
  };
}

const pad = (n: number) => String(n).padStart(2, '0');
/** The local calendar day of a time, as YYYY-MM-DD. */
export const localDate = (iso: string): string => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** The three lines printed on the die. A chip is taped out when every cell is placed or gold. */
export function chipMarking(problems: ProblemSummary[]): [string, string, string] {
  const { total, placed, gold } = progressCounts(problems);
  const lastFinished = problems.flatMap((p) => p.lastFinishedAt ?? []).sort().at(-1);
  const status = total === 0 || placed < total ? 'TAPE-OUT WHEN FULL'
    : gold === total ? 'GOLDEN SAMPLE'
    : `TAPED OUT ${lastFinished ? localDate(lastFinished) : ''}`.trim();
  return ['RTL PRACTICE', `${total} CELLS · ${placed} PLACED`, status];
}
