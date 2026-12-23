import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parse } from 'yaml';
import { BLOCKS } from '../../shared/blocks.ts';
import type { Followup, Problem, ProblemMeta, PublicProblem, ReviewPoint, Rubric } from '../../shared/types.ts';

const readYaml = <T>(path: string): T => parse(readFileSync(path, 'utf8')) as T;
const readText = (path: string): string => readFileSync(path, 'utf8').trim();
const isDir = (path: string): boolean => existsSync(path) && statSync(path).isDirectory();

function loadFollowups(problemDir: string): Followup[] {
  const root = join(problemDir, 'followups');
  if (!isDir(root)) return [];
  return readdirSync(root)
    .filter((name) => isDir(join(root, name)))
    .sort()
    .map((name) => {
      const dir = join(root, name);
      const meta = readYaml<{ type: 'code' | 'discussion'; title: string; topModule?: string }>(join(dir, 'meta.yaml'));
      const rubricPath = join(dir, 'rubric.yaml');
      const points = existsSync(rubricPath) ? (readYaml<{ points?: ReviewPoint[] }>(rubricPath).points ?? []) : [];
      return {
        id: name.replace(/^\d+-/, ''),
        dir: name,
        type: meta.type,
        title: meta.title,
        prompt: readText(join(dir, 'prompt.md')),
        topModule: meta.topModule,
        points,
      };
    });
}

export function loadProblem(dir: string, id: string): Problem {
  const problemDir = resolve(dir, id);
  const meta = readYaml<ProblemMeta>(join(problemDir, 'meta.yaml'));
  const rubric = readYaml<Rubric>(join(problemDir, 'rubric.yaml'));
  return {
    meta: { ...meta, tags: meta.tags ?? [], companies: meta.companies ?? [] },
    statement: readText(join(problemDir, 'problem.md')),
    rubric: { whiteboard: rubric.whiteboard ?? [], code_review: rubric.code_review ?? [] },
    dir: problemDir,
    followups: loadFollowups(problemDir),
  };
}

export function loadBank(dir: string): Problem[] {
  return readdirSync(dir)
    .filter((name) => existsSync(join(dir, name, 'meta.yaml')))
    .sort()
    .map((name) => loadProblem(dir, name));
}

export function loadValidBank(dir: string): Problem[] {
  const problems = loadBank(dir);
  const errors = validateBankShape(problems);
  if (errors.length > 0) {
    throw new Error(`Problem bank has errors (fix them, then run npm run validate-bank):\n${errors.join('\n')}`);
  }
  return problems;
}

export function toPublicProblem(p: Problem): PublicProblem {
  return { meta: p.meta, statement: p.statement, followupCount: p.followups.length };
}

export function validateProblemShape(p: Problem): string[] {
  const errors: string[] = [];
  const id = p.meta?.id ?? '(unknown)';
  if (!p.meta?.topModule) errors.push(`${id}: meta.yaml has no topModule`);
  if (!BLOCKS.some((b) => b.id === p.meta?.block)) errors.push(`${id}: block must be one of ${BLOCKS.map((b) => b.id).join(', ')}`);
  if (typeof p.meta?.mark !== 'string' || !/^\S{1,6}$/.test(p.meta.mark)) errors.push(`${id}: mark must be 1 to 6 characters with no spaces`);
  const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
  const companies: unknown = p.meta?.companies;
  const companiesOk =
    Array.isArray(companies) &&
    companies.every((c) => typeof c === 'object' && c !== null && isText(c.name) && isText(c.source) && (c.note === undefined || typeof c.note === 'string'));
  if (!companiesOk) {
    errors.push(`${id}: companies must be a list of { name, source, note? } entries`);
  } else {
    const names = new Set<string>();
    for (const c of companies as { name: string }[]) {
      if (names.has(c.name)) errors.push(`${id}: company "${c.name}" is listed twice`);
      names.add(c.name);
    }
  }
  const seen = new Set<string>();
  for (const w of p.rubric.whiteboard) {
    if (seen.has(w.id)) errors.push(`${id}: duplicate id "${w.id}" in whiteboard rubric`);
    seen.add(w.id);
    if (!Array.isArray(w.hints) || w.hints.length !== 2) errors.push(`${id}: point "${w.id}" must have exactly 2 hints`);
    if (w.level !== 'must' && w.level !== 'plus') errors.push(`${id}: point "${w.id}" has invalid level "${w.level}"`);
  }
  if (!p.rubric.whiteboard.some((w) => w.level === 'must')) errors.push(`${id}: whiteboard rubric has no must point`);
  for (const f of p.followups) {
    const dir = join(p.dir, 'followups', f.dir);
    if (f.type === 'code') {
      if (!isDir(join(dir, 'tb'))) errors.push(`${id}: code follow-up ${f.dir} has no tb/`);
      if (!isDir(join(dir, 'ref'))) errors.push(`${id}: code follow-up ${f.dir} has no ref/`);
    } else if (f.type === 'discussion') {
      if (f.points.length === 0) errors.push(`${id}: discussion follow-up ${f.dir} has no points`);
    } else {
      errors.push(`${id}: follow-up ${f.dir} has invalid type "${String(f.type)}"`);
    }
  }
  return errors;
}

/** One error per mark that a second problem repeats: the die tells its cells apart by mark. */
export function repeatedMarks(problems: Problem[]): string[] {
  const owner = new Map<string, string>();
  return problems.flatMap(({ meta }) => {
    if (!meta.mark) return []; // a missing mark is that problem's own error
    const first = owner.get(meta.mark);
    if (first === undefined) {
      owner.set(meta.mark, meta.id);
      return [];
    }
    return [`mark "${meta.mark}" is used by both ${first} and ${meta.id}`];
  });
}

/** The shape errors of every problem, then the errors only the bank as a whole can have. */
export function validateBankShape(problems: Problem[]): string[] {
  return [...problems.flatMap((p) => validateProblemShape(p)), ...repeatedMarks(problems)];
}
