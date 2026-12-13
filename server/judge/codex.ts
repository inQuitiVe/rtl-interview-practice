import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import Ajv from 'ajv';
import type { Settings } from '../../shared/types.ts';
import { runProcess } from '../proc.ts';
import { ClaudeError, logCall, type ClaudeCallOptions } from './claude.ts';
import { commandPath, envWithoutKeys } from './grader.ts';

/**
 * Codex features that would bring the user's own setup into a grading call. `--ignore-user-config`
 * alone still started their connectors on 2026-12-12; these stop them. Keep the list short: an
 * unknown feature name makes `codex exec` fail outright.
 */
const DISABLED_FEATURES = ['apps', 'plugins', 'memories', 'multi_agent'];

const ajv = new Ajv({ allErrors: true, strict: false });

function buildArgs(o: ClaudeCallOptions, model: string, schemaPath: string, outPath: string, images: string[]): string[] {
  return [
    'exec',
    '--ignore-user-config',
    '--ignore-rules',
    '--skip-git-repo-check',
    '--ephemeral',
    '--sandbox', 'read-only',
    ...DISABLED_FEATURES.flatMap((f) => ['--disable', f]),
    '-m', model,
    // A JSON string is a valid TOML basic string, so the prompt reaches Codex verbatim.
    '-c', `developer_instructions=${JSON.stringify(o.systemPrompt)}`,
    '--output-schema', schemaPath,
    '-o', outPath,
    ...images.flatMap((p) => ['-i', p]),
    // `-i` takes several values: without `--` the prompt would be read as one more image.
    '--', o.userPrompt,
  ];
}

/** Codex prints API failures as `ERROR: {json}`; prefer the API's own message, else the last line. */
function exitMessage(stderr: string): string {
  const lines = stderr.split('\n').map((l) => l.trim()).filter(Boolean);
  for (const line of [...lines].reverse()) {
    const m = /^ERROR: (\{.*\})$/.exec(line);
    if (!m) continue;
    try {
      const msg: unknown = JSON.parse(m[1])?.error?.message;
      if (typeof msg === 'string' && msg) return msg;
    } catch {
      // Not JSON after all: fall through to the last line.
    }
  }
  return lines.at(-1) ?? '';
}

async function invoke<T>(o: ClaudeCallOptions, s: Settings, model: string, dir: string, images: string[]): Promise<T> {
  const schemaPath = join(dir, 'schema.json');
  const outPath = join(dir, 'answer.json');
  writeFileSync(schemaPath, JSON.stringify(o.schema));
  // stdin is closed by runProcess: `codex exec` reads it to the end before it starts.
  const r = await runProcess(commandPath(s.codexCommand), buildArgs(o, model, schemaPath, outPath, images), {
    cwd: dir,
    timeoutMs: s.claudeTimeoutMs,
    env: envWithoutKeys(),
  });

  if (r.spawnError) throw new ClaudeError('spawn', `Could not start "${s.codexCommand}": ${r.spawnError.message}`);
  if (r.timedOut) throw new ClaudeError('timeout', `codex did not answer within ${s.claudeTimeoutMs} ms`);
  if (r.code !== 0) throw new ClaudeError('exit', `codex exited with code ${r.code}: ${exitMessage(r.stderr) || '(no message)'}`);
  const text = existsSync(outPath) ? readFileSync(outPath, 'utf8').trim() : '';
  if (!text) throw new ClaudeError('bad_output', 'codex wrote no answer');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ClaudeError('bad_output', `codex's answer is not JSON: ${text.slice(0, 200)}`);
  }
  const validate = ajv.compile(o.schema);
  if (!validate(data)) throw new ClaudeError('schema', `codex's answer does not match the schema: ${ajv.errorsText(validate.errors)}`);
  return data as T;
}

/**
 * Runs `codex exec` headless on the user's ChatGPT login and returns the validated JSON answer.
 * Always in a fresh temp dir (o.cwd is ignored), with the images copied in and attached with -i.
 * Errors are ClaudeErrors, so the site reports them the same way for either provider.
 */
export async function callCodex<T>(o: ClaudeCallOptions, s: Settings, model: string): Promise<{ data: T; durationMs: number }> {
  const start = Date.now();
  let dir: string | undefined;
  try {
    dir = mkdtempSync(join(tmpdir(), 'codex-call-'));
    const images = (o.imagePaths ?? []).map((p, i) => {
      const copy = join(dir!, `${i}_${basename(p)}`);
      copyFileSync(p, copy);
      return copy;
    });
    const data = await invoke<T>(o, s, model, dir, images);
    const durationMs = Date.now() - start;
    logCall(s, { at: new Date(start).toISOString(), stage: o.stage, provider: 'codex', model, ok: true, durationMs });
    return { data, durationMs };
  } catch (err) {
    const kind = err instanceof ClaudeError ? err.kind : 'spawn';
    logCall(s, { at: new Date(start).toISOString(), stage: o.stage, provider: 'codex', model, ok: false, durationMs: Date.now() - start, errorKind: kind });
    throw err instanceof ClaudeError ? err : new ClaudeError(kind, err instanceof Error ? err.message : String(err));
  } finally {
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
}
