import { loadProblem } from '../../server/problems/bank.ts';
import { loadSettings } from '../../server/config.ts';
import { validateProblem } from '../../server/problems/validate.ts';

const settings = loadSettings();

describe('validateProblem', () => {
  it('mini is valid', async () => {
    const r = await validateProblem(loadProblem('tests/fixtures/problems', 'mini'), settings);
    expect(r.lines.join('\n')).not.toMatch(/FAIL|did not|passed every test/);
    expect(r.ok).toBe(true);
  });

  it('a mutant that passes is reported', async () => {
    const r = await validateProblem(loadProblem('tests/fixtures/problems-weak', 'weak'), settings);
    expect(r.ok).toBe(false);
    expect(r.lines.join('\n')).toMatch(/mutants\/m1\.sv passed every test/);
  });
});
