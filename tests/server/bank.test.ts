import { loadBank, loadProblem, toPublicProblem, validateProblemShape } from '../../server/problems/bank.ts';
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
});
