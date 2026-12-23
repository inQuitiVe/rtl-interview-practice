// Run one or more design files against a testbench, each on its own, the way the app runs a submission.
// Use it while writing: for the reference before the rubric exists, for the other correct designs of
// the fairness check, and for a mutant you are trying out. Run from the repo root:
//
//   npx tsx .claude/skills/add-rtl-problem/scripts/run-design.ts <tb dir> <design.sv> [<design.sv> ...]
//
//   npx tsx .claude/skills/add-rtl-problem/scripts/run-design.ts problems/wrr-arbiter/tb \
//       problems/wrr-arbiter/ref/wrr_arbiter.sv /tmp/work/alt_onehot.sv /tmp/work/alt_sync_reset.sv
//
// Each design is one file, as a submission is. Prints per design: the result, every failing test,
// the build time, the run time and the size of wave.vcd. The build waits up to 10 minutes (a busy
// machine is slow); the run keeps the app's own limit (simRunTimeoutMs).
// The verilator arguments are those of server/sim/verilator.ts: keep the two the same.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { loadSettings } from '../../../../server/config.ts';
import { runProcess } from '../../../../server/proc.ts';
import { parseTbOutput } from '../../../../server/sim/parseTbOutput.ts';

const [tbDir, ...designs] = process.argv.slice(2);
if (!tbDir || designs.length === 0) {
  console.error('usage: npx tsx .claude/skills/add-rtl-problem/scripts/run-design.ts <tb dir> <design.sv> [<design.sv> ...]');
  process.exit(2);
}
const settings = loadSettings();
const HDL_RE = /\.(sv|svh|v|vh)$/;
const tbFiles = existsSync(tbDir) ? readdirSync(tbDir).filter((f) => HDL_RE.test(f)).sort() : [];
if (tbFiles.length === 0) {
  console.error(`${tbDir} has no testbench files`);
  process.exit(2);
}
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

for (const design of designs) {
  if (!existsSync(design)) {
    console.log(`${design}: file not found`);
    continue;
  }
  const build = mkdtempSync(join(tmpdir(), 'run-design-'));
  try {
    mkdirSync(join(build, 'tb'));
    mkdirSync(join(build, 'rtl'));
    for (const f of tbFiles) copyFileSync(join(tbDir, f), join(build, 'tb', f));
    const rtl = join('rtl', `0_${basename(design)}`);
    copyFileSync(resolve(design), join(build, rtl));
    const args = ['--binary', '--timing', '--trace', '-Wno-fatal', '--top-module', 'tb', '-Mdir', 'obj', ...tbFiles.map((f) => join('tb', f)), rtl];
    const t0 = Date.now();
    const b = await runProcess('verilator', args, { cwd: build, timeoutMs: Math.max(settings.simBuildTimeoutMs, 600_000) });
    const buildMs = Date.now() - t0;
    if (b.spawnError || b.timedOut || b.code !== 0) {
      const why = b.spawnError ? `could not start verilator: ${b.spawnError.message}` : b.timedOut ? 'the build timed out' : 'did not compile';
      console.log(`${design}: COMPILE ERROR (${why}, ${seconds(buildMs)})`);
      for (const l of (b.stdout + b.stderr).split(/\r?\n/).filter((x) => /^%(Error|Warning)/.test(x)).slice(0, 12)) console.log(`  ${l}`);
      continue;
    }
    const t1 = Date.now();
    const r = await runProcess(join(build, 'obj', 'Vtb'), [], { cwd: build, timeoutMs: settings.simRunTimeoutMs });
    const runMs = Date.now() - t1;
    const { tests, done } = parseTbOutput(r.stdout);
    const failing = tests.filter((t) => !t.passed);
    const vcd = join(build, 'wave.vcd');
    const size = existsSync(vcd) ? `${(statSync(vcd).size / 1e6).toFixed(2)} MB` : 'none';
    const status = r.timedOut ? 'TIMEOUT' : done && tests.length > 0 && failing.length === 0 ? 'PASS' : 'FAIL';
    console.log(`${design}: ${status}  ${tests.length - failing.length}/${tests.length} tests  build ${seconds(buildMs)}  run ${seconds(runMs)}  wave.vcd ${size}`);
    if (r.timedOut) console.log(`  no DONE within ${seconds(settings.simRunTimeoutMs)}: the user would see only "timeout"`);
    else if (!done) console.log('  the testbench never printed DONE');
    for (const t of failing) {
      const detail = [t.cycle !== undefined ? `cycle=${t.cycle}` : '', t.expected !== undefined ? `expected=${t.expected}` : '', t.got !== undefined ? `got=${t.got}` : ''].filter(Boolean).join(' ');
      console.log(`  FAIL ${t.name} ${detail}`);
    }
  } finally {
    rmSync(build, { recursive: true, force: true });
  }
}
