// Fast checks of the problem bank that need no simulation. Run from the repo root:
//
//   npx tsx .claude/skills/add-rtl-problem/scripts/check-bank.ts            every problem
//   npx tsx .claude/skills/add-rtl-problem/scripts/check-bank.ts <id> ...   file checks for these only
//   npx tsx .claude/skills/add-rtl-problem/scripts/check-bank.ts --list     the bank as a table
//
// The shape of the whole bank is always checked (meta fields, rubric shape, repeated marks), because
// one problem can break it for all. ERROR lines make the exit code 1. WARN lines are conventions of
// the bank that the app does not enforce: fix them, or say in your report why one does not apply.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { loadSettings } from '../../../../server/config.ts';
import * as bank from '../../../../server/problems/bank.ts';
import type { Problem } from '../../../../shared/types.ts';

const args = process.argv.slice(2);
const list = args.includes('--list');
const only = args.filter((a) => !a.startsWith('--'));
const dir = loadSettings().problemsDir;

const errors: string[] = [];
const warnings: string[] = [];
const isDir = (p: string) => existsSync(p) && statSync(p).isDirectory();
const files = (p: string, re: RegExp) => (isDir(p) ? readdirSync(p).filter((f) => re.test(f)).sort() : []);
const read = (p: string) => readFileSync(p, 'utf8');

// A folder with a meta.yaml that cannot be loaded (a missing rubric.yaml, broken YAML) stops the app from starting.
const problems: Problem[] = [];
for (const name of readdirSync(dir).sort()) {
  if (!existsSync(join(dir, name, 'meta.yaml'))) continue;
  try {
    problems.push(bank.loadProblem(dir, name));
  } catch (e) {
    errors.push(`${name}: cannot be loaded: ${e instanceof Error ? e.message : String(e)}`);
  }
}

const shape = (bank as { validateBankShape?: (ps: Problem[]) => string[] }).validateBankShape;
errors.push(...(shape ? shape(problems) : problems.flatMap((p) => bank.validateProblemShape(p))));

/**
 * The app's Markdown renderer (web/src/lib/markdown.tsx) knows headings, paragraphs, fenced code
 * blocks, lists, `inline code` and **bold**. Anything else is shown as raw characters.
 */
function checkMarkdown(label: string, text: string): void {
  let inFence = false;
  text.split(/\r?\n/).forEach((line, k) => {
    const at = `${label}:${k + 1}`;
    if (/^\s*```/.test(line)) {
      if (!inFence && /^\s+```/.test(line)) errors.push(`${at}: a code block inside a list item is not rendered; put it at the left margin, outside the list`);
      inFence = !inFence;
      return;
    }
    if (inFence) return;
    if (/^\s*\|.*\|\s*$/.test(line)) errors.push(`${at}: Markdown tables are not rendered; use a fenced code block of aligned text`);
    const prose = line.replace(/`[^`]*`/g, '').replace(/\*\*[^*]+\*\*/g, '');
    if (/\]\(/.test(prose)) warnings.push(`${at}: links and images are not rendered`);
    if (/<\/?[a-zA-Z][^>]*>/.test(prose)) warnings.push(`${at}: HTML is shown as text`);
    if (/(^|[\s(])\*[^\s*][^*]*\*(?=$|[\s).,;:])/.test(prose) || /(^|[\s(])_[^\s_][^_]*_(?=$|[\s).,;:])/.test(prose))
      warnings.push(`${at}: *italic* is not rendered; use **bold** or plain text`);
    if (/^\s*>/.test(prose)) warnings.push(`${at}: block quotes are not rendered`);
  });
  if (inFence) errors.push(`${label}: a code block is never closed`);
}

/** tb/, ref/ and mutants/ of the problem itself or of one code follow-up. */
function checkDesignSet(label: string, root: string, topModule: string): void {
  const tb = files(join(root, 'tb'), /\.(sv|v)$/);
  if (tb.length === 0) {
    errors.push(`${label}tb/ has no testbench`);
  } else {
    const src = tb.map((f) => read(join(root, 'tb', f))).join('\n');
    if (!/\bmodule\s+tb\b/.test(src)) errors.push(`${label}tb/: the top module must be named tb`);
    if (!/"wave\.vcd"/.test(src)) warnings.push(`${label}tb/: no $dumpfile("wave.vcd"); the app shows that wave to the user`);
    if (!/\bDONE\b/.test(src)) errors.push(`${label}tb/: never prints DONE, so every run counts as a failure`);
    if (new RegExp(`\\bmodule\\s+${topModule}\\b`).test(src)) errors.push(`${label}tb/: defines ${topModule}, which the candidate writes`);
  }
  const declares = new RegExp(`\\bmodule\\s+${topModule}\\b`);
  const ref = files(join(root, 'ref'), /\.(sv|v)$/);
  if (ref.length === 0) errors.push(`${label}ref/ has no design file`);
  else if (!ref.some((f) => declares.test(read(join(root, 'ref', f))))) errors.push(`${label}ref/: no file declares module ${topModule}`);
  if (ref.length > 1) warnings.push(`${label}ref/: ${ref.length} files; the candidate submits one file, so keep the reference in one file too`);
  const mutants = files(join(root, 'mutants'), /\.(sv|v)$/);
  if (mutants.length < 3) warnings.push(`${label}mutants/: ${mutants.length} mutants; the bank keeps 3 or more`);
  for (const f of mutants) {
    if (!declares.test(read(join(root, 'mutants', f)))) errors.push(`${label}mutants/${f}: does not declare module ${topModule}`);
    if (!/^m\d+_[a-z0-9_]+\.sv$/.test(f)) warnings.push(`${label}mutants/${f}: name it m<N>_<the_mistake>.sv`);
  }
}

function checkProblem(p: Problem): void {
  const id = p.meta.id;
  const folder = p.dir.split('/').pop();
  if (folder !== id) errors.push(`${id}: the folder is named ${folder}; folder name and id must be the same`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) warnings.push(`${id}: ids are lowercase words joined by hyphens`);
  if (!/^[a-z][a-z0-9_]*$/.test(p.meta.topModule ?? '')) warnings.push(`${id}: topModule "${p.meta.topModule}" is not snake_case`);
  if (!['easy', 'medium', 'hard'].includes(p.meta.difficulty)) errors.push(`${id}: difficulty must be easy, medium or hard`);
  if (typeof p.meta.suggestedMinutes !== 'number') errors.push(`${id}: suggestedMinutes must be a number`);
  if (p.meta.tags.length === 0) warnings.push(`${id}: no tags`);

  const top = p.meta.topModule;
  if (!/^# \S/.test(p.statement)) warnings.push(`${id}: problem.md should start with "# <title>"`);
  if (!new RegExp(`\\bmodule\\s+${top}\\b`).test(p.statement)) warnings.push(`${id}: problem.md does not show the interface of module ${top}`);
  if (!/^## Behavior\s*$/m.test(p.statement)) warnings.push(`${id}: problem.md has no "## Behavior" section`);
  checkMarkdown(`${id}/problem.md`, p.statement);

  const must = p.rubric.whiteboard.filter((w) => w.level === 'must').length;
  const plus = p.rubric.whiteboard.length - must;
  if (must < 2 || must > 5) warnings.push(`${id}: ${must} must points on the whiteboard; the bank keeps 3 or 4`);
  if (plus < 1) warnings.push(`${id}: no plus point on the whiteboard`);
  if (p.rubric.code_review.length < 3) warnings.push(`${id}: ${p.rubric.code_review.length} code review points; the bank keeps 4 or 5`);
  const reviewIds = p.rubric.code_review.map((c) => c.id);
  if (new Set(reviewIds).size !== reviewIds.length) errors.push(`${id}: a code review id is used twice`);

  checkDesignSet(`${id}: `, p.dir, top);

  const tops = new Set([top]);
  const numbers = new Set<string>();
  for (const f of p.followups) {
    const label = `${id}: followups/${f.dir}/`;
    const root = join(p.dir, 'followups', f.dir);
    const m = /^(\d\d)-[a-z0-9]+(-[a-z0-9]+)*$/.exec(f.dir);
    if (!m) errors.push(`${label} must be named NN-slug; the app orders follow-ups by this name`);
    else if (numbers.has(m[1])) errors.push(`${label} repeats the number ${m[1]}`);
    else numbers.add(m[1]);
    checkMarkdown(`${id}/followups/${f.dir}/prompt.md`, f.prompt);
    if (f.type === 'code') {
      if (!f.topModule) warnings.push(`${label} meta.yaml has no topModule; give the follow-up its own module name`);
      else if (tops.has(f.topModule)) warnings.push(`${label} reuses the module name ${f.topModule}`);
      if (f.topModule) tops.add(f.topModule);
      if (existsSync(join(root, 'rubric.yaml'))) warnings.push(`${label} rubric.yaml is never read for a code follow-up`);
      checkDesignSet(label, root, f.topModule ?? top);
    } else if (f.type === 'discussion') {
      if (f.points.length < 3 || f.points.length > 5) warnings.push(`${label} ${f.points.length} points; the bank keeps 3 to 5`);
      const ids = f.points.map((x) => x.id);
      if (new Set(ids).size !== ids.length) errors.push(`${label} a point id is used twice`);
      for (const d of ['tb', 'ref', 'mutants']) if (isDir(join(root, d))) warnings.push(`${label} has ${d}/ but its type is discussion`);
    }
  }
  if (p.followups.length === 0) warnings.push(`${id}: no follow-up`);
  else if (!p.followups.some((f) => f.type === 'discussion')) warnings.push(`${id}: no discussion follow-up`);
}

const known = new Set(problems.map((p) => p.meta.id));
for (const id of only) if (!known.has(id) && !errors.some((e) => e.startsWith(`${id}:`))) errors.push(`${id}: no such problem in ${dir}/`);
for (const p of problems) if (only.length === 0 || only.includes(p.meta.id)) checkProblem(p);

// A test that counts the real bank must be updated together with the bank.
const countTest = 'tests/server/bank.test.ts';
if (existsSync(countTest)) {
  const m = /expect\(bank\)\.toHaveLength\((\d+)\)/.exec(read(countTest));
  if (m && Number(m[1]) !== problems.length) errors.push(`${countTest} expects ${m[1]} problems but the bank has ${problems.length}; change the number there`);
}

// Any other test that spells out the real bank (a list of problem ids) goes stale without failing.
function testFiles(root: string): string[] {
  if (!isDir(root)) return [];
  return readdirSync(root).flatMap((name) => {
    const path = join(root, name);
    if (isDir(path)) return name === 'fixtures' ? [] : testFiles(path);
    return /\.test\.tsx?$/.test(name) ? [path] : [];
  });
}
for (const file of testFiles('tests')) {
  const src = read(file);
  const quoted = (id: string) => src.includes(`'${id}'`) || src.includes(`"${id}"`);
  const named = problems.filter((p) => quoted(p.meta.id));
  const missing = problems.filter((p) => !quoted(p.meta.id)).map((p) => p.meta.id);
  if (named.length >= 10 && missing.length > 0 && missing.length <= 5) warnings.push(`${file} lists the problems of the bank but not ${missing.join(', ')}; add ${missing.length === 1 ? 'it' : 'them'} there, or tell the user if that file is not yours to change`);
}

if (list) {
  const pad = (s: string, n: number) => s.padEnd(n);
  console.log(`${pad('id', 22)}${pad('block', 7)}${pad('mark', 8)}${pad('level', 8)}${pad('min', 5)}${pad('tags', 34)}follow-ups`);
  for (const p of problems) {
    const fu = p.followups.map((f) => `${f.dir}(${f.type === 'code' ? 'code' : 'disc'})`).join(' ');
    console.log(`${pad(p.meta.id, 22)}${pad(String(p.meta.block ?? '-'), 7)}${pad(String(p.meta.mark ?? '-'), 8)}${pad(p.meta.difficulty, 8)}${pad(String(p.meta.suggestedMinutes), 5)}${pad(p.meta.tags.join(', '), 34)}${fu}`);
  }
  const tags = [...new Set(problems.flatMap((p) => p.meta.tags))].sort();
  console.log(`\ntags in use: ${tags.join(', ')}`);
}

for (const w of warnings) console.log(`WARN  ${w}`);
for (const e of errors) console.log(`ERROR ${e}`);
console.log(`${problems.length} problems, ${errors.length} errors, ${warnings.length} warnings`);
process.exit(errors.length > 0 ? 1 : 0);
