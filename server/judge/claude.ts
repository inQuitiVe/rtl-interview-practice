import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import Ajv from 'ajv';
import type { Settings } from '../../shared/types.ts';
import { runProcess } from '../proc.ts';

export interface ClaudeCallOptions {
  stage: string;
  systemPrompt: string;
  userPrompt: string;
  schema: object;
  imagePaths?: string[];
  /**
   * Working directory for the CLI. Leave it out: each call then runs in a fresh temp dir with
   * the images copied in, which costs ~5k input tokens instead of ~36k from inside the project
   * (docs/notes/toolchain-findings.md). When given, images are referenced where they are.
   */
  cwd?: string;
}

export type ClaudeErrorKind = 'spawn' | 'timeout' | 'exit' | 'bad_output' | 'schema';

export class ClaudeError extends Error {
  kind: ClaudeErrorKind;
  constructor(kind: ClaudeErrorKind, message: string) {
    super(message);
    this.name = 'ClaudeError';
    this.kind = kind;
  }
}

/** Never hand API credentials to the CLI: calls must run on the claude.ai subscription login. */
const STRIPPED_ENV = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN'];

const ajv = new Ajv({ allErrors: true, strict: false });

function buildArgs(o: ClaudeCallOptions, s: Settings, images: string[]): string[] {
  const prompt =
    images.length === 0
      ? o.userPrompt
      : images.map((p) => `Read the image file at this exact path: "${p}".`).join('\n') + '\n\n' + o.userPrompt;
  const args = [
    '-p', prompt,
    '--output-format', 'json',
    '--json-schema', JSON.stringify(o.schema),
    '--no-session-persistence',
    '--strict-mcp-config',
    '--setting-sources', 'project',
    '--system-prompt', o.systemPrompt,
  ];
  if (images.length > 0) args.push('--tools', 'Read', '--allowedTools', 'Read');
  else args.push('--tools', '');
  if (s.model) args.push('--model', s.model);
  return args;
}

function parseEnvelope(stdout: string): Record<string, unknown> | undefined {
  try {
    const v: unknown = JSON.parse(stdout);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

export interface CallLogEntry {
  at: string; stage: string; provider: 'claude' | 'codex'; model: string | null; ok: boolean; durationMs: number; errorKind?: ClaudeErrorKind;
}

/** Appends one line per AI call (either provider) to logs/ai-calls.jsonl. */
export function logCall(s: Settings, entry: CallLogEntry) {
  try {
    mkdirSync(s.logsDir, { recursive: true });
    appendFileSync(join(s.logsDir, 'ai-calls.jsonl'), JSON.stringify(entry) + '\n');
  } catch {
    // The call log is best-effort; it must never turn a good answer into a failure.
  }
}

async function invoke<T>(o: ClaudeCallOptions, s: Settings, cwd: string, images: string[]): Promise<T> {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of STRIPPED_ENV) delete env[k];
  const command = s.claudeCommand.includes('/') ? resolve(s.claudeCommand) : s.claudeCommand;
  const r = await runProcess(command, buildArgs(o, s, images), { cwd, timeoutMs: s.claudeTimeoutMs, env });

  if (r.spawnError) throw new ClaudeError('spawn', `Could not start "${s.claudeCommand}": ${r.spawnError.message}`);
  if (r.timedOut) throw new ClaudeError('timeout', `claude did not answer within ${s.claudeTimeoutMs} ms`);
  const envelope = parseEnvelope(r.stdout);
  if (r.code !== 0) {
    const msg = typeof envelope?.result === 'string' && envelope.result ? envelope.result : r.stderr.trim();
    throw new ClaudeError('exit', `claude exited with code ${r.code}: ${msg || '(no message)'}`);
  }
  if (!envelope) throw new ClaudeError('bad_output', `claude printed something that is not a JSON envelope: ${r.stdout.slice(0, 200)}`);
  if (envelope.is_error === true) throw new ClaudeError('exit', `claude reported an error: ${String(envelope.result ?? '')}`);
  if (!('structured_output' in envelope) || envelope.structured_output == null) {
    throw new ClaudeError('bad_output', 'claude returned no structured_output');
  }
  const validate = ajv.compile(o.schema);
  if (!validate(envelope.structured_output)) {
    throw new ClaudeError('schema', `claude's answer does not match the schema: ${ajv.errorsText(validate.errors)}`);
  }
  return envelope.structured_output as T;
}

/** Runs `claude -p` headless with a JSON schema and returns the validated structured output. */
export async function callClaude<T>(o: ClaudeCallOptions, s: Settings): Promise<{ data: T; durationMs: number }> {
  const start = Date.now();
  const ownDir = o.cwd === undefined ? mkdtempSync(join(tmpdir(), 'claude-call-')) : undefined;
  try {
    const cwd = ownDir ?? o.cwd!;
    const images = (o.imagePaths ?? []).map((p, i) => {
      if (!ownDir) return resolve(p);
      const copy = join(ownDir, `${i}_${basename(p)}`);
      copyFileSync(p, copy);
      return copy;
    });
    const data = await invoke<T>(o, s, cwd, images);
    const durationMs = Date.now() - start;
    logCall(s, { at: new Date(start).toISOString(), stage: o.stage, provider: 'claude', model: s.model, ok: true, durationMs });
    return { data, durationMs };
  } catch (err) {
    // Anything that is not a ClaudeError is a local setup failure (temp dir, image copy): the call never started.
    const kind = err instanceof ClaudeError ? err.kind : 'spawn';
    logCall(s, { at: new Date(start).toISOString(), stage: o.stage, provider: 'claude', model: s.model, ok: false, durationMs: Date.now() - start, errorKind: kind });
    throw err instanceof ClaudeError ? err : new ClaudeError(kind, err instanceof Error ? err.message : String(err));
  } finally {
    if (ownDir) rmSync(ownDir, { recursive: true, force: true });
  }
}
