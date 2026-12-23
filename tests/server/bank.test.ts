import { appendFileSync, cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CompanyRef } from '../../shared/types.ts';
import { loadBank, loadProblem, loadValidBank, toPublicProblem, validateBankShape, validateProblemShape } from '../../server/problems/bank.ts';
import { loadSettings } from '../../server/config.ts';

describe('problem bank', () => {
  it('loads the mini problem', () => {
    const [p] = loadBank('tests/fixtures/problems');
    expect(p.meta).toMatchObject({ id: 'mini', topModule: 'dummy' });
    expect(p.rubric.whiteboard.filter((w) => w.level === 'must')).toHaveLength(2);
    expect(p.followups.map((f) => [f.dir, f.type])).toEqual([['01-code', 'code'], ['02-talk', 'discussion']]);
    expect(p.followups[1].points.length).toBeGreaterThan(0);
  });

  it('public problem leaks nothing', () => {
    const p = loadProblem('tests/fixtures/problems', 'mini');
    const json = JSON.stringify(toPublicProblem(p));
    for (const w of p.rubric.whiteboard) {
      expect(json).not.toContain(w.point);
      w.hints.forEach((h) => expect(json).not.toContain(h));
    }
    p.followups.forEach((f) => expect(json).not.toContain(f.prompt));
    expect(toPublicProblem(p).followupCount).toBe(2);
  });

  it('flags malformed problems', () => {
    const p = loadProblem('tests/fixtures/problems', 'mini');
    const bad = structuredClone(p);
    bad.rubric.whiteboard[0].hints = ['only one'];
    bad.rubric.whiteboard[1].id = bad.rubric.whiteboard[0].id;
    bad.rubric.whiteboard.forEach((w) => (w.level = 'plus'));
    const errs = validateProblemShape(bad).join('\n');
    expect(errs).toMatch(/exactly 2 hints/);
    expect(errs).toMatch(/duplicate id/);
    expect(errs).toMatch(/no must point/);
  });

  it('loads settings from config/settings.json', () => {
    expect(loadSettings()).toMatchObject({ claudeCommand: 'claude', port: 5174, simRunTimeoutMs: 10000 });
  });

  it('companies default to an empty list and load as written', () => {
    expect(loadProblem('tests/fixtures/problems', 'mini').meta.companies).toEqual([]);
    const dir = mkdtempSync(join(tmpdir(), 'bank-companies-'));
    cpSync('tests/fixtures/problems/mini', join(dir, 'mini'), { recursive: true });
    appendFileSync(join(dir, 'mini', 'meta.yaml'), 'companies:\n  - name: Globex\n    source: my onsite\n    note: asked twice\n  - name: Acme\n    source: a friend\n');
    expect(loadProblem(dir, 'mini').meta.companies).toEqual([
      { name: 'Globex', source: 'my onsite', note: 'asked twice' },
      { name: 'Acme', source: 'a friend' },
    ]);
  });

  it('flags companies that are not a list of named, sourced, distinct entries', () => {
    const p = loadProblem('tests/fixtures/problems', 'mini');
    const withCompanies = (c: unknown) => validateProblemShape({ ...p, meta: { ...p.meta, companies: c as CompanyRef[] } }).join('\n');
    const BAD = /mini: companies must be a list of \{ name, source, note\? \} entries/;
    expect(withCompanies('Acme')).toMatch(BAD);
    expect(withCompanies(['Acme'])).toMatch(BAD);
    expect(withCompanies([{ name: 'Acme', source: ' ' }])).toMatch(BAD);
    expect(withCompanies([{ name: '', source: 'x' }])).toMatch(BAD);
    expect(withCompanies([{ name: 'Acme', source: 'x', note: 3 }])).toMatch(BAD);
    expect(withCompanies([{ name: 'Acme', source: 'x' }, { name: 'Acme', source: 'y' }])).toMatch(/mini: company "Acme" is listed twice/);
    expect(withCompanies([{ name: 'Acme', source: 'x' }, { name: 'acme', source: 'y', note: 'n' }])).toBe('');
  });

  it('loadValidBank returns the same problems as loadBank for a valid bank', () => {
    expect(loadValidBank('tests/fixtures/problems').map((p) => p.meta.id)).toEqual(loadBank('tests/fixtures/problems').map((p) => p.meta.id));
  });

  it('loadValidBank refuses a bank with shape errors', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bank-invalid-'));
    cpSync('tests/fixtures/problems/mini', join(dir, 'mini'), { recursive: true });
    appendFileSync(join(dir, 'mini', 'meta.yaml'), 'companies: Nvidia\n');
    expect(() => loadValidBank(dir)).toThrow(/Problem bank has errors/);
    expect(() => loadValidBank(dir)).toThrow(/mini: companies must be a list of \{ name, source, note\? \} entries/);
  });

  it('requires a known block and a mark of 1 to 6 characters', () => {
    const p = loadProblem('tests/fixtures/problems', 'mini');
    const bad = (meta: object) => validateProblemShape({ ...p, meta: { ...p.meta, ...meta } as typeof p.meta });
    expect(validateProblemShape(p)).toEqual([]);
    expect(bad({ block: 'cpu' })).toEqual(['mini: block must be one of io, clock, flow, arb, mem, logic']);
    expect(bad({ block: undefined })).toHaveLength(1);
    for (const mark of [undefined, '', 'TOOLONG', 'A B']) expect(bad({ mark })).toEqual(['mini: mark must be 1 to 6 characters with no spaces']);
  });

  it('rejects a mark used by two problems', () => {
    const a = loadProblem('tests/fixtures/problems', 'mini');
    const b = { ...a, meta: { ...a.meta, id: 'other' } };
    expect(validateBankShape([a, b])).toEqual([`mark "${a.meta.mark}" is used by both mini and other`]);
    const unmarked = (id: string) => ({ ...a, meta: { ...a.meta, id, mark: undefined as unknown as string } });
    expect(validateBankShape([unmarked('p'), unmarked('q')])).toEqual(['p: mark must be 1 to 6 characters with no spaces', 'q: mark must be 1 to 6 characters with no spaces']);
  });

  it('every problem in the real bank has a block and a unique mark', () => {
    const bank = loadBank(loadSettings().problemsDir);
    expect(validateBankShape(bank)).toEqual([]);
    expect(bank).toHaveLength(29);
  });
});
