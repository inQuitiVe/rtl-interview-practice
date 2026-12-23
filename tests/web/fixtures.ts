import type { ProblemMeta, ProblemSummary } from '../../shared/types.ts';

/** A problem as the server lists it: easy, in the logic block, never tried. The mark is the id, upper-cased and cut to six. */
export function summary(id: string, title: string, over: Omit<Partial<ProblemSummary>, 'meta'> & { meta?: Partial<ProblemMeta> } = {}): ProblemSummary {
  const { meta, ...rest } = over;
  return {
    meta: {
      id, title, difficulty: 'easy', tags: [], companies: [], suggestedMinutes: 10, topModule: 'm',
      block: 'logic', mark: id.toUpperCase().slice(0, 6), ...meta,
    },
    attempts: 0, standing: 'unplaced', finishedSessions: 0, ...rest,
  };
}
