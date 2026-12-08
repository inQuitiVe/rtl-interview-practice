import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import type { SimResult } from '../../shared/types.ts';
import { runProcess } from '../proc.ts';
import { parseTbOutput } from './parseTbOutput.ts';

export interface SimOptions {
  rtlFiles: string[];
  tbDir: string;
  workDir: string;
  buildTimeoutMs: number;
  runTimeoutMs: number;
}

const HDL_RE = /\.(sv|svh|v|vh)$/;

/**
 * Builds and runs the testbench. GNU Make refuses paths with spaces (see docs/notes/toolchain-findings.md),
 * so all sources are copied into a fresh space-free temp dir and built there; outputs land in `workDir`.
 */
export async function runSimulation(o: SimOptions): Promise<SimResult> {
  const build = mkdtempSync(join(tmpdir(), 'rtlsim-'));
  try {
    const tbFiles = readdirSync(o.tbDir).filter((f) => HDL_RE.test(f)).sort();
    mkdirSync(join(build, 'tb'));
    mkdirSync(join(build, 'rtl'));
    const tbRel = tbFiles.map((f) => {
      copyFileSync(join(o.tbDir, f), join(build, 'tb', f));
      return join('tb', f);
    });
    const rtlRel = o.rtlFiles.map((f, i) => {
      const name = `${i}_${basename(f)}`;
      copyFileSync(resolve(f), join(build, 'rtl', name));
      return join('rtl', name);
    });
    const args = ['--binary', '--timing', '--trace', '-Wno-fatal', '--top-module', 'tb', '-Mdir', 'obj', ...tbRel, ...rtlRel];
    const b = await runProcess('verilator', args, { cwd: build, timeoutMs: o.buildTimeoutMs });
    if (b.spawnError || b.timedOut || b.code !== 0) {
      const why = b.spawnError ? `Could not start verilator: ${b.spawnError.message}\n` : b.timedOut ? 'Build timed out.\n' : '';
      return { status: 'compile_error', tests: [], log: why + b.stdout + b.stderr };
    }
    const r = await runProcess(join(build, 'obj', 'Vtb'), [], { cwd: build, timeoutMs: o.runTimeoutMs });
    const { tests, done } = parseTbOutput(r.stdout);
    const log = r.stdout + r.stderr;
    let vcdPath: string | undefined;
    if (existsSync(join(build, 'wave.vcd'))) {
      mkdirSync(o.workDir, { recursive: true });
      vcdPath = join(o.workDir, 'wave.vcd');
      copyFileSync(join(build, 'wave.vcd'), vcdPath);
    }
    if (r.timedOut) return { status: 'timeout', tests, log: log + `\nSimulation timed out after ${o.runTimeoutMs} ms.`, vcdPath };
    const status = done && tests.length > 0 && tests.every((t) => t.passed) ? 'pass' : 'fail';
    return { status, tests, log, vcdPath };
  } finally {
    rmSync(build, { recursive: true, force: true });
  }
}

/**
 * Lints RTL with -Wall and returns the `%Warning-…` header lines.
 * DECLFILENAME is off: the app names files (rtl-attempt-N.sv), not the user.
 */
export async function runLint(rtlFiles: string[], topModule: string): Promise<string[]> {
  const args = ['--lint-only', '-Wall', '-Wno-DECLFILENAME', '--top-module', topModule, ...rtlFiles.map((f) => resolve(f))];
  const r = await runProcess('verilator', args, {
    cwd: process.cwd(),
    timeoutMs: 60_000,
  });
  return (r.stdout + r.stderr)
    .split(/\r?\n/)
    .filter((l) => l.startsWith('%Warning-'))
    .map((l) => l.trim());
}
