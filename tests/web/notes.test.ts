import type { NoteSummary } from '../../shared/types.ts';
import { categoriesOf, versionMessage } from '../../web/src/lib/notes.ts';

const N = (slug: string, category: string): NoteSummary => ({ slug, title: slug, category, tags: [], updated: '2026-12-19T10:00:00.000Z' });

it('categoriesOf deduplicates and sorts', () => {
  expect(categoriesOf([N('a', 'Low Power'), N('b', 'Design Verification'), N('c', 'Low Power')])).toEqual(['Design Verification', 'Low Power']);
  expect(categoriesOf([])).toEqual([]);
});

describe('versionMessage', () => {
  it('says what happened to the version and the push', () => {
    expect(versionMessage({ committed: true, commit: 'c', branch: 'main', pushed: true })).toBe('Version saved and pushed');
    expect(versionMessage({ committed: true, commit: 'c', branch: 'feat/notes', pushed: false })).toBe(
      'Version saved on feat/notes; it goes to GitHub after that branch is merged into main',
    );
    expect(versionMessage({ committed: true, commit: 'c', branch: 'main', pushed: false, pushError: 'offline' })).toBe('Version saved, but the push failed: offline');
    expect(versionMessage({ committed: false, branch: 'main', pushed: true })).toBe('Nothing changed since the last version; earlier versions pushed');
    expect(versionMessage({ committed: false, branch: 'main', pushed: false, pushError: 'offline' })).toBe(
      'Nothing changed since the last version, and the push failed: offline',
    );
    expect(versionMessage({ committed: false, branch: 'main', pushed: false })).toBe('Nothing changed since the last version');
  });
});
