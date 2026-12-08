import type { Difficulty, ProblemSummary } from '../../shared/types.ts';
import { allCompanies, filterAndSortProblems } from '../../web/src/lib/problemList.ts';

const P = (id: string, o: { attempts?: number; lastPracticedAt?: string; tags?: string[]; difficulty?: Difficulty; companies?: string[] } = {}): ProblemSummary => ({
  meta: { id, title: id.toUpperCase(), difficulty: o.difficulty ?? 'easy', tags: o.tags ?? [], companies: (o.companies ?? []).map((name) => ({ name, source: 'test' })), suggestedMinutes: 10, topModule: 'm' },
  attempts: o.attempts ?? 0,
  ...(o.lastPracticedAt ? { lastPracticedAt: o.lastPracticedAt } : {}),
});

describe('filterAndSortProblems', () => {
  const list = [P('a', { attempts: 2, lastPracticedAt: '2026-12-01' }), P('b', { attempts: 0 }), P('c', { tags: ['fsm'] })];

  it('filters by tag and difficulty, sorts never-attempted first', () => {
    const out = filterAndSortProblems(list, { sort: 'never-attempted' });
    expect(out[0].meta.id).toBe('b');
    expect(out.map((p) => p.meta.id)).toEqual(['b', 'c', 'a']);
    expect(filterAndSortProblems(list, { tag: 'fsm', sort: 'least-recent' }).map((p) => p.meta.id)).toEqual(['c']);
    expect(filterAndSortProblems([...list, P('d', { difficulty: 'hard' })], { difficulty: 'hard', sort: 'least-recent' }).map((p) => p.meta.id)).toEqual(['d']);
  });

  it('least-recent puts the oldest practice first and unattempted last', () => {
    const out = filterAndSortProblems([P('n'), P('x', { attempts: 1, lastPracticedAt: '2026-12-05' }), P('y', { attempts: 1, lastPracticedAt: '2026-11-01' })], { sort: 'least-recent' });
    expect(out.map((p) => p.meta.id)).toEqual(['y', 'x', 'n']);
  });

  it('does not modify the input list', () => {
    const copy = structuredClone(list);
    filterAndSortProblems(list, { sort: 'least-recent' });
    expect(list).toEqual(copy);
  });
});

it('filters by company, combined with the other filters', () => {
  const l = [P('a', { companies: ['Acme'], tags: ['fsm'] }), P('b', { companies: ['Globex', 'Acme'] }), P('c')];
  expect(filterAndSortProblems(l, { company: 'Acme', sort: 'never-attempted' }).map((p) => p.meta.id)).toEqual(['a', 'b']);
  expect(filterAndSortProblems(l, { company: 'Acme', tag: 'fsm', sort: 'never-attempted' }).map((p) => p.meta.id)).toEqual(['a']);
  expect(filterAndSortProblems(l, { company: 'Globex', tag: 'fsm', sort: 'never-attempted' })).toEqual([]);
});

it('allCompanies lists every company once, sorted', () => {
  expect(allCompanies([P('a', { companies: ['Globex', 'Acme'] }), P('b', { companies: ['Acme'] }), P('c')])).toEqual(['Acme', 'Globex']);
  expect(allCompanies([P('c')])).toEqual([]);
});
