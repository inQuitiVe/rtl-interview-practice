// Usage: npm run validate-bank [-- <problemsDir>]
// Prints one report per problem; exits 1 if any problem is not OK.
import { loadSettings } from '../server/config.ts';
import { loadBank } from '../server/problems/bank.ts';
import { validateProblem } from '../server/problems/validate.ts';

const settings = loadSettings();
const dir = process.argv[2] ?? settings.problemsDir;
let failed = 0;
for (const p of loadBank(dir)) {
  const r = await validateProblem(p, settings);
  console.log(`${r.problemId}: ${r.ok ? 'OK' : 'FAILED'}`);
  for (const line of r.lines) console.log(`  ${line}`);
  if (!r.ok) failed++;
}
process.exit(failed > 0 ? 1 : 0);
