import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import type { GraderChoice, GraderInfo, GraderModel, Settings } from '../../shared/types.ts';
import { runProcess } from '../proc.ts';

/** A grader choice that is not on offer (a PUT naming an unknown model). */
export class GraderChoiceError extends Error {
  name = 'GraderChoiceError';
}

/** No AI: the user checks the work against the rubric points (self-check spec §4.4). */
export const SELF_CHECK: GraderModel = { provider: 'self', model: 'self-check', label: 'No AI (self-check)' };

/**
 * Claude CLI aliases: each always points at the newest model of its line. No `fable`: on
 * 2026-12-12 the installed CLI ran it as claude-opus-4-8, the same model as `opus`.
 */
export const CLAUDE_MODELS: GraderModel[] = [
  { provider: 'claude', model: 'opus', label: 'Opus' },
  { provider: 'claude', model: 'sonnet', label: 'Sonnet' },
  { provider: 'claude', model: 'haiku', label: 'Haiku' },
];

/** Keys that would make a CLI bill an API account instead of the user's subscription login. */
export const AI_KEY_ENV = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY'];

export function envWithoutKeys(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of AI_KEY_ENV) delete env[k];
  return env;
}

export const commandPath = (cmd: string): string => (cmd.includes('/') ? resolve(cmd) : cmd);

/**
 * The Codex models the installed CLI can use, from its own catalog (`codex debug models`), keeping
 * the ones it marks visible. Not ~/.codex/models_cache.json: a newer Codex client writes that file,
 * and on 2026-12-12 it listed gpt-6.x models this CLI rejects on a ChatGPT login. Any failure: none.
 */
export async function listCodexModels(s: Settings): Promise<GraderModel[]> {
  const r = await runProcess(commandPath(s.codexCommand), ['debug', 'models'], { cwd: tmpdir(), timeoutMs: 15_000, env: envWithoutKeys() });
  if (r.spawnError || r.timedOut || r.code !== 0) return [];
  try {
    const catalog: unknown = JSON.parse(r.stdout);
    const models = (catalog as { models?: unknown })?.models;
    if (!Array.isArray(models)) return [];
    return models
      .filter((m): m is { slug: string; display_name?: unknown; visibility?: unknown } => typeof m?.slug === 'string' && m.visibility === 'list')
      .map((m) => ({ provider: 'codex' as const, model: m.slug, label: typeof m.display_name === 'string' ? m.display_name : m.slug }));
  } catch {
    return [];
  }
}

function readChoice(path: string): GraderChoice | undefined {
  try {
    const v = JSON.parse(readFileSync(path, 'utf8')) as Partial<GraderChoice>;
    if ((v.provider === 'self' || v.provider === 'claude' || v.provider === 'codex') && typeof v.model === 'string' && v.model) return { provider: v.provider, model: v.model };
  } catch {
    // Missing or unreadable: use the default.
  }
  return undefined;
}

export interface GraderStore {
  /** The grader for the next submission. */
  current(): GraderChoice;
  info(): Promise<GraderInfo>;
  /** Saves a choice that is on offer; throws GraderChoiceError otherwise and keeps the old one. */
  choose(c: GraderChoice): Promise<GraderInfo>;
}

/**
 * The grader chosen in the top bar, remembered in `s.graderFile`. With nothing saved it is Claude
 * with the model named in config/settings.json, and the self-check when none is named there, so a
 * fresh checkout needs no AI account. A saved choice that is no longer offered stays current until
 * another is chosen: its calls then fail with the CLI's own message.
 */
export function createGraderStore(s: Settings): GraderStore {
  let choice: GraderChoice = readChoice(s.graderFile) ??
    (s.model ? { provider: 'claude', model: s.model } : { provider: SELF_CHECK.provider, model: SELF_CHECK.model });
  const models = async () => [SELF_CHECK, ...CLAUDE_MODELS, ...(await listCodexModels(s))];
  return {
    current: () => choice,
    async info() {
      return { current: choice, models: await models() };
    },
    async choose(c) {
      const all = await models();
      if (!all.some((m) => m.provider === c.provider && m.model === c.model)) {
        throw new GraderChoiceError(`${c.provider} model "${c.model}" is not offered`);
      }
      const next: GraderChoice = { provider: c.provider, model: c.model };
      mkdirSync(dirname(s.graderFile), { recursive: true });
      writeFileSync(s.graderFile, JSON.stringify(next, null, 2) + '\n');
      choice = next;
      return { current: choice, models: all };
    },
  };
}
