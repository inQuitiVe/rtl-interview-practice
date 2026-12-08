import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import type { Problem, Settings, SimResult } from '../../shared/types.ts';
import { runSimulation } from '../sim/verilator.ts';
import { validateProblemShape } from './bank.ts';

export interface ValidationReport {
  problemId: string;
  ok: boolean;
  lines: string[];
}

/** Design sources only: headers are pulled in by `include, never compiled on their own. */
const DESIGN_RE = /\.(sv|v)$/;

const designFiles = (dir: string): string[] =>
  existsSync(dir) ? readdirSync(dir).filter((f) => DESIGN_RE.test(f)).sort().map((f) => join(dir, f)) : [];

const failingNames = (r: SimResult): string =>
  r.tests.filter((t) => !t.passed).map((t) => t.name).join(', ') || '(no test names)';

const logHead = (log: string): string => log.split(/\r?\n/).filter((l) => l.trim()).slice(0, 3).join(' | ');

/**
 * Checks one tb/ref/mutants set (the problem itself, or one code follow-up):
 * the ref must pass, and every mutant must compile and fail at least one test.
 * `label` prefixes every line, e.g. "" or "followups/01-async/".
 */
async function checkDesignSet(label: string, dir: string, s: Settings, lines: string[]): Promise<boolean> {
  const tbDir = join(dir, 'tb');
  if (!existsSync(tbDir)) {
    lines.push(`${label}tb/ is missing`);
    return false;
  }
  const refFiles = designFiles(join(dir, 'ref'));
  if (refFiles.length === 0) {
    lines.push(`${label}ref/ has no design files`);
    return false;
  }
  const work = mkdtempSync(join(tmpdir(), 'validate-'));
  const sim = (rtlFiles: string[]) =>
    runSimulation({ rtlFiles, tbDir, workDir: work, buildTimeoutMs: s.simBuildTimeoutMs, runTimeoutMs: s.simRunTimeoutMs });
  try {
    let ok = true;
    const ref = await sim(refFiles);
    if (ref.status === 'pass') {
      lines.push(`${label}ref/ passed ${ref.tests.length} tests`);
    } else {
      ok = false;
      const detail = ref.status === 'fail' ? `failing: ${failingNames(ref)}` : logHead(ref.log);
      lines.push(`${label}ref/ did not pass (${ref.status}): ${detail}`);
    }
    const mutants = designFiles(join(dir, 'mutants'));
    if (mutants.length === 0) {
      ok = false;
      lines.push(`${label}mutants/ is empty; add at least one broken version so the testbench is shown to catch bugs`);
    }
    for (const m of mutants) {
      const name = `${label}mutants/${basename(m)}`;
      const r = await sim([m]);
      if (r.status === 'fail') {
        lines.push(`${name} caught (failing: ${failingNames(r)})`);
        continue;
      }
      ok = false;
      if (r.status === 'pass') lines.push(`${name} passed every test; the testbench cannot tell it apart from the ref`);
      else if (r.status === 'compile_error') lines.push(`${name} did not compile; a mutant must compile and fail a test: ${logHead(r.log)}`);
      else lines.push(`${name} timed out; the testbench should print a FAIL (add a watchdog) instead of hanging`);
    }
    return ok;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** Bank validation (spec §6.3): shape checks, then ref-passes / every-mutant-fails for the problem and each code follow-up. */
export async function validateProblem(p: Problem, s: Settings): Promise<ValidationReport> {
  const lines = validateProblemShape(p);
  let ok = lines.length === 0;
  if (!(await checkDesignSet('', p.dir, s, lines))) ok = false;
  for (const f of p.followups) {
    if (f.type !== 'code') continue;
    if (!(await checkDesignSet(`followups/${f.dir}/`, join(p.dir, 'followups', f.dir), s, lines))) ok = false;
  }
  return { problemId: p.meta?.id ?? basename(p.dir), ok, lines };
}
