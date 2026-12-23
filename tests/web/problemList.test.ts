import type { Difficulty, ProblemSummary } from '../../shared/types.ts';
import { allCompanies, filterAndSortProblems, matchesFilter, type ProblemFilter } from '../../web/src/lib/problemList.ts';
import { summary } from './fixtures.ts';

const P = (id: string, o: { attempts?: number; lastPracticedAt?: string; tags?: string[]; difficulty?: Difficulty; companies?: string[] } = {}): ProblemSummary => ({
  meta: { id, title: id.toUpperCase(), difficulty: o.difficulty ?? 'easy', tags: o.tags ?? [], companies: (o.companies ?? []).map((name) => ({ name, source: 'test' })), suggestedMinutes: 10, topModule: 'm', block: 'logic', mark: 'X' },
  attempts: o.attempts ?? 0,
  standing: 'unplaced',
  finishedSessions: 0,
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

describe('search, standing and block', () => {
  const FIFO = summary('sync-fifo', 'Synchronous FIFO', { standing: 'hot', meta: { block: 'flow', tags: ['valid-ready'] } });
  const LFSR = summary('lfsr', '8-bit LFSR (v1.0)', { standing: 'gold', meta: { block: 'logic' } });
  const SPI = summary('spi-master', 'SPI Master', { meta: { block: 'io', tags: ['serial'] } });
  const I2S = summary('i2s-tx', 'I2S Transmitter', { standing: 'placed', meta: { block: 'io', tags: ['serial'] } });
  const list = [FIFO, LFSR, SPI, I2S];

  /** The ids a filter keeps; matchesFilter, which dims the die, must agree. */
  const kept = (f: Omit<ProblemFilter, 'sort'>) => {
    const ids = filterAndSortProblems(list, { ...f, sort: 'block' }).map((p) => p.meta.id);
    expect(list.filter((p) => matchesFilter(p, f)).map((p) => p.meta.id).sort()).toEqual([...ids].sort());
    return ids;
  };

  it('finds a title or a tag, whatever the case', () => {
    expect(kept({ query: 'fifo' })).toEqual(['sync-fifo']);
    expect(kept({ query: 'SERIAL' })).toEqual(['i2s-tx', 'spi-master']);
    expect(kept({ query: 'nothing' })).toEqual([]);
  });

  it('takes the query literally and ignores spaces around it', () => {
    expect(kept({ query: '(v1.0' })).toEqual(['lfsr']);
    expect(kept({ query: '.*' })).toEqual([]);
    expect(kept({ query: '  spi ' })).toEqual(['spi-master']);
    expect(kept({ query: '   ' })).toHaveLength(4);
  });

  it('keeps one standing, combined with the other filters', () => {
    expect(kept({ standing: 'hot' })).toEqual(['sync-fifo']);
    expect(kept({ standing: 'unplaced' })).toEqual(['spi-master']);
    expect(kept({ standing: 'hot', query: 'spi' })).toEqual([]);
  });

  it('sorts by block, then by id', () => expect(kept({})).toEqual(['i2s-tx', 'spi-master', 'sync-fifo', 'lfsr']));
});
