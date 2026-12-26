import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { loadSettings } from '../../server/config.ts';
import { callCodex } from '../../server/judge/codex.ts';

const tmpLogs = mkdtempSync(join(tmpdir(), 'codex-logs-'));
const argvOut = join(mkdtempSync(join(tmpdir(), 'codex-argv-')), 'argv.json');
const s = { ...loadSettings(), codexCommand: 'tests/fixtures/fake-codex.mjs', claudeTimeoutMs: 2000, logsDir: tmpLogs };
const schema = { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'], additionalProperties: false };
const call = (over: Partial<Parameters<typeof callCodex>[0]> = {}) =>
  callCodex<{ answer: string }>({ stage: 't', systemPrompt: 'SYS "quoted"\nline two', userPrompt: '-starts with a dash', schema, ...over }, s, 'gpt-test-luna');

const saved = { ...process.env };
function env(vars: Record<string, string>) {
  process.env = { ...saved, FAKE_ARGV_OUT: argvOut, ...vars };
}
afterEach(() => {
  process.env = { ...saved };
});
type Recorded = { argv: string[]; cwd: string; hasOpenaiKey: boolean; hasCodexKey: boolean; schema: unknown; cwdFiles: string[] };
const readCall = (): Recorded => JSON.parse(readFileSync(argvOut, 'utf8'));
const readLastLogLine = () => JSON.parse(readFileSync(join(tmpLogs, 'ai-calls.jsonl'), 'utf8').trim().split('\n').at(-1)!);
const argAfter = (argv: string[], flag: string) => argv[argv.indexOf(flag) + 1];

describe('callCodex', () => {
  it('passes the isolation flags, model, developer instructions and schema file', async () => {
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"answer":"hi"}' });
    expect((await call()).data).toEqual({ answer: 'hi' });
    const { argv, schema: sent } = readCall();
    expect(argv[0]).toBe('exec');
    expect(argv).toEqual(expect.arrayContaining(['--ignore-user-config', '--ignore-rules', '--skip-git-repo-check', '--ephemeral']));
    expect(argAfter(argv, '--sandbox')).toBe('read-only');
    const disabled = argv.flatMap((a, i) => (a === '--disable' ? [argv[i + 1]] : []));
    expect(disabled).toEqual(['apps', 'plugins', 'memories', 'multi_agent']);
    expect(argAfter(argv, '-m')).toBe('gpt-test-luna');
    expect(argAfter(argv, '-c')).toBe('developer_instructions="SYS \\"quoted\\"\\nline two"');
    expect(sent).toEqual(schema);
    expect(argv).toContain('-o');
    expect(argv).not.toContain('--dangerously-bypass-approvals-and-sandbox');
  });

  it('user prompt is last, after --', async () => {
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"answer":"x"}' });
    await call();
    const { argv } = readCall();
    expect(argv.at(-2)).toBe('--');
    expect(argv.at(-1)).toBe('-starts with a dash');
  });

  it('images are copied into the temp dir and passed with -i', async () => {
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"answer":"img"}' });
    await call({ imagePaths: [resolve('tests/fixtures/halves.png')] });
    const { argv, cwdFiles } = readCall();
    const copied = cwdFiles.find((f) => f.endsWith('halves.png'));
    expect(copied).toBeDefined();
    expect(argAfter(argv, '-i').endsWith(`/${copied}`)).toBe(true);
    expect(argv.indexOf('-i')).toBeLessThan(argv.indexOf('--'));
  });

  it('strips OpenAI keys and runs in a temp dir, not the project', async () => {
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"answer":"k"}', OPENAI_API_KEY: 'sk-test', CODEX_API_KEY: 'ck-test' });
    await call();
    const { hasOpenaiKey, hasCodexKey, cwd } = readCall();
    expect(hasOpenaiKey).toBe(false);
    expect(hasCodexKey).toBe(false);
    expect(cwd).not.toBe(process.cwd());
  });

  it.each([
    ['garbage', 'bad_output'],
    ['nooutput', 'bad_output'],
    ['exit', 'exit'],
    ['sleep', 'timeout'],
    ['badschema', 'schema'],
  ])('%s -> %s', async (mode, kind) => {
    env({ FAKE_MODE: mode, FAKE_DATA: '{"nope":1}' });
    await expect(call()).rejects.toMatchObject({ kind });
  });

  it('uses the API error message on a non-zero exit', async () => {
    env({ FAKE_MODE: 'exit' });
    await expect(call()).rejects.toThrow(/codex exited with code 1: FAKE-EXIT-MESSAGE/);
  });

  it('reports a missing command as spawn', async () => {
    env({ FAKE_MODE: 'ok' });
    await expect(callCodex({ stage: 't', systemPrompt: 'S', userPrompt: 'U', schema }, { ...s, codexCommand: 'no-such-codex-cli-xyz' }, 'm')).rejects.toMatchObject({ kind: 'spawn' });
  });

  it('logs provider and model', async () => {
    env({ FAKE_MODE: 'exit' });
    await call().catch(() => {});
    expect(readLastLogLine()).toMatchObject({ stage: 't', ok: false, errorKind: 'exit', provider: 'codex', model: 'gpt-test-luna' });
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"answer":"y"}' });
    await call();
    expect(readLastLogLine()).toMatchObject({ stage: 't', ok: true, provider: 'codex', model: 'gpt-test-luna', durationMs: expect.any(Number) });
  });
});
