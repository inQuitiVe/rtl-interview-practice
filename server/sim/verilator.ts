import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import type { NoteLint, SimResult } from '../../shared/types.ts';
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

/**
 * Lints a code string on its own (a free note): no top module is named, so Verilator picks it,
 * and a file with several tops shows MULTITOP. -Wno-fatal keeps warnings from ending in an
 * "%Error: Exiting due to N warning(s)" line, which is not a real error.
 */
export async function lintSource(code: string): Promise<NoteLint> {
  const dir = mkdtempSync(join(tmpdir(), 'note-lint-'));
  try {
    const file = join(dir, 'code.sv');
    writeFileSync(file, code);
    const r = await runProcess('verilator', ['--lint-only', '-Wall', '-Wno-DECLFILENAME', '-Wno-fatal', file], { cwd: dir, timeoutMs: 60_000 });
    if (r.spawnError) throw new Error(`Verilator could not run: ${r.spawnError.message}`);
    if (r.timedOut) throw new Error('Verilator lint timed out');
    // Show "code.sv:2:8", not the temp folder it was linted in.
    const lines = (r.stdout + r.stderr)
      .split(/\r?\n/)
      .map((l) => l.split(`${dir}/`).join('').trim());
    return {
      errors: lines.filter((l) => l.startsWith('%Error') && !l.startsWith('%Error: Exiting due to')),
      warnings: lines.filter((l) => l.startsWith('%Warning-')),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
