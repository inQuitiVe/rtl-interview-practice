import { loadDraft, saveDraft } from '../../web/src/lib/drafts.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('drafts', () => {
  it('drafts round-trip and survive a broken storage', () => {
    saveDraft('s1', 'rtl', 'module m;');
    expect(loadDraft('s1', 'rtl')).toBe('module m;');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(loadDraft('s1', 'rtl')).toBeNull();
    expect(() => saveDraft('s1', 'rtl', 'x')).not.toThrow();
  });

  it('keeps sessions and keys apart', () => {
    saveDraft('s1', 'followup-0', 'A');
    saveDraft('s2', 'followup-0', 'B');
    expect(loadDraft('s1', 'followup-0')).toBe('A');
    expect(loadDraft('s2', 'followup-0')).toBe('B');
    expect(loadDraft('s1', 'ports')).toBeNull();
  });
});
