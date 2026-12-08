import type { Difficulty, ProblemSummary } from '../../../shared/types.ts';

export type ProblemSort = 'never-attempted' | 'least-recent';

const byId = (a: ProblemSummary, b: ProblemSummary) => a.meta.id.localeCompare(b.meta.id);
const attempted = (p: ProblemSummary) => p.attempts > 0 && !!p.lastPracticedAt;

/**
 * never-attempted: unattempted problems first (by id), then the rest, oldest practice first.
 * least-recent: oldest practice first, unattempted last.
 */
export function filterAndSortProblems(list: ProblemSummary[], f: { tag?: string; difficulty?: Difficulty; company?: string; sort: ProblemSort }): ProblemSummary[] {
  const kept = list.filter((p) => (!f.tag || p.meta.tags.includes(f.tag)) && (!f.difficulty || p.meta.difficulty === f.difficulty) && (!f.company || p.meta.companies.some((c) => c.name === f.company)));
  const never = kept.filter((p) => !attempted(p)).sort(byId);
  const done = kept.filter(attempted).sort((a, b) => a.lastPracticedAt!.localeCompare(b.lastPracticedAt!) || byId(a, b));
  return f.sort === 'never-attempted' ? [...never, ...done] : [...done, ...never];
}

export const allTags = (list: ProblemSummary[]): string[] => [...new Set(list.flatMap((p) => p.meta.tags))].sort();

export const allCompanies = (list: ProblemSummary[]): string[] => [...new Set(list.flatMap((p) => p.meta.companies.map((c) => c.name)))].sort((a, b) => a.localeCompare(b));
