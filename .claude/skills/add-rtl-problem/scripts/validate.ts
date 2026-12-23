// Simulate only the named problems: the ref must pass every test and every mutant must be caught,
// for the problem itself and for each of its code follow-ups. Run from the repo root:
//
//   npx tsx .claude/skills/add-rtl-problem/scripts/validate.ts <id> [<id> ...]
//
// `npm run validate-bank` does the same for the whole bank, which takes the better part of an hour.
// This one also waits longer for a build, because a busy machine makes Verilator builds slow and the
// app would report that as "did not compile: Build timed out". The run limit stays the app's own
// (simRunTimeoutMs): a testbench that needs longer than that fails for the user too.
// It does not look at the rest of the bank, so run check-bank.ts as well (repeated marks, text checks).
// Each "caught" line lists every failing test: check that the test named after the mutant's mistake
// is among them, in every parameter set where the mistake can show.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadSettings } from '../../../../server/config.ts';
import { loadProblem } from '../../../../server/problems/bank.ts';
import { validateProblem } from '../../../../server/problems/validate.ts';

const ids = process.argv.slice(2);
if (ids.length === 0) {
  console.error('usage: npx tsx .claude/skills/add-rtl-problem/scripts/validate.ts <problem-id> [<problem-id> ...]');
  process.exit(2);
}
const base = loadSettings();
const settings = { ...base, simBuildTimeoutMs: Math.max(base.simBuildTimeoutMs, 600_000) };
let failed = 0;
for (const id of ids) {
  if (!existsSync(join(settings.problemsDir, id, 'meta.yaml'))) {
    console.log(`${id}: FAILED\n  ${settings.problemsDir}/${id}/meta.yaml not found`);
    failed++;
    continue;
  }
  let report;
  try {
    report = await validateProblem(loadProblem(settings.problemsDir, id), settings);
  } catch (e) {
    console.log(`${id}: FAILED\n  cannot be loaded: ${e instanceof Error ? e.message : String(e)}`);
    failed++;
    continue;
  }
  console.log(`${report.problemId}: ${report.ok ? 'OK' : 'FAILED'}`);
  for (const line of report.lines) {
    // A compiler log is long and its first line says enough; a list of failing tests is shown whole.
    const isLog = /did not compile|did not pass \((compile_error|timeout)\)/.test(line);
    console.log(`  ${isLog && line.length > 400 ? `${line.slice(0, 400)} ...` : line}`);
    const caught = /^(.*mutants\/\S+) caught \(failing: (.*)\)$/.exec(line);
    if (caught && caught[2].split(', ').every((name) => /random/i.test(name)))
      console.log(`  NOTE ${caught[1]}: only random tests catch it; add a scenario test named after this mistake`);
  }
  if (!report.ok) failed++;
}
process.exit(failed > 0 ? 1 : 0);
