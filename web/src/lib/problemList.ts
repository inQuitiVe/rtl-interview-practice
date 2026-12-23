import { BLOCKS } from '../../../shared/blocks.ts';
import type { Difficulty, ProblemSummary } from '../../../shared/types.ts';

export type ProblemSort = 'never-attempted' | 'least-recent' | 'block';
export interface ProblemFilter {
  tag?: string; difficulty?: Difficulty; company?: string; standing?: 'unplaced' | 'hot';
  /** Found as typed, in any case, in the title or in a tag. */
  query?: string;
  sort: ProblemSort;
}

const byId = (a: ProblemSummary, b: ProblemSummary) => a.meta.id.localeCompare(b.meta.id);
const attempted = (p: ProblemSummary) => p.attempts > 0 && !!p.lastPracticedAt;
const blockIndex = (p: ProblemSummary) => BLOCKS.findIndex((b) => b.id === p.meta.block);

/** Whether a problem passes every filter that is set. The table hides the others; the die dims them. */
export function matchesFilter(p: ProblemSummary, f: Omit<ProblemFilter, 'sort'>): boolean {
  const { tags, difficulty, companies, title } = p.meta;
  const query = f.query?.trim().toLowerCase();
  return (!f.tag || tags.includes(f.tag))
    && (!f.difficulty || difficulty === f.difficulty)
    && (!f.company || companies.some((c) => c.name === f.company))
    && (!f.standing || p.standing === f.standing)
    && (!query || [title, ...tags].some((text) => text.toLowerCase().includes(query)));
}

/**
 * never-attempted: unattempted problems first (by id), then the rest, oldest practice first.
 * least-recent: oldest practice first, unattempted last.
 * block: the order of the blocks on the die, by id within a block.
 */
export function filterAndSortProblems(list: ProblemSummary[], f: ProblemFilter): ProblemSummary[] {
  const kept = list.filter((p) => matchesFilter(p, f));
  if (f.sort === 'block') return kept.sort((a, b) => blockIndex(a) - blockIndex(b) || byId(a, b));
  const never = kept.filter((p) => !attempted(p)).sort(byId);
  const done = kept.filter(attempted).sort((a, b) => a.lastPracticedAt!.localeCompare(b.lastPracticedAt!) || byId(a, b));
  return f.sort === 'never-attempted' ? [...never, ...done] : [...done, ...never];
}

export const allTags = (list: ProblemSummary[]): string[] => [...new Set(list.flatMap((p) => p.meta.tags))].sort();

export const allCompanies = (list: ProblemSummary[]): string[] => [...new Set(list.flatMap((p) => p.meta.companies.map((c) => c.name)))].sort((a, b) => a.localeCompare(b));
