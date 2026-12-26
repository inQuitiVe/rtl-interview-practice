import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { loadSettings } from '../../server/config.ts';
import { callClaude } from '../../server/judge/claude.ts';

const tmpLogs = mkdtempSync(join(tmpdir(), 'claude-logs-'));
const argvOut = join(mkdtempSync(join(tmpdir(), 'claude-argv-')), 'argv.json');
const s = { ...loadSettings(), claudeCommand: 'tests/fixtures/fake-claude.mjs', claudeTimeoutMs: 2000, logsDir: tmpLogs };
const schema = { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'], additionalProperties: false };
const call = () => callClaude<{ answer: string }>({ stage: 't', systemPrompt: 'SYS', userPrompt: 'USER', schema, cwd: tmpdir() }, s);

const saved = { ...process.env };
function env(vars: Record<string, string>) {
  process.env = { ...saved, FAKE_ARGV_OUT: argvOut, ...vars };
}
afterEach(() => {
  process.env = { ...saved };
});
const readCall = (): { argv: string[]; cwd: string; hasApiKey: boolean; hasAuthToken: boolean } =>
  JSON.parse(readFileSync(argvOut, 'utf8'));
const readArgv = () => readCall().argv;
const readLastLogLine = () => JSON.parse(readFileSync(join(tmpLogs, 'ai-calls.jsonl'), 'utf8').trim().split('\n').at(-1)!);
const argAfter = (argv: string[], flag: string) => argv[argv.indexOf(flag) + 1];

describe('callClaude', () => {
  it('returns structured data and passes the right flags', async () => {
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"answer":"hi"}' });
    expect((await call()).data).toEqual({ answer: 'hi' });
    const argv = readArgv();
    expect(argv).toEqual(expect.arrayContaining(['-p', '--json-schema', '--system-prompt', 'SYS']));
    expect(argv).toEqual(expect.arrayContaining(['--output-format', 'json', '--no-session-persistence', '--strict-mcp-config']));
    expect(argAfter(argv, '--setting-sources')).toBe('project');
    expect(argAfter(argv, '--tools')).toBe('');
    expect(argAfter(argv, '-p')).toBe('USER');
    expect(JSON.parse(argAfter(argv, '--json-schema'))).toEqual(schema);
    expect(argv).not.toContain('--bare');
  });

  it('adds --model when configured', async () => {
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"answer":"x"}' });
    await callClaude({ stage: 't', systemPrompt: 'S', userPrompt: 'U', schema, cwd: tmpdir() }, { ...s, model: 'sonnet' });
    expect(readArgv().join(' ')).toContain('--model sonnet');
  });

  it.each([
    ['garbage', 'bad_output'],
    ['exit', 'exit'],
    ['sleep', 'timeout'],
    ['badschema', 'schema'],
  ])('%s -> %s', async (mode, kind) => {
    env({ FAKE_MODE: mode, FAKE_DATA: '{"nope":1}' });
    await expect(call()).rejects.toMatchObject({ kind });
  });

  it('uses the CLI error message on a non-zero exit', async () => {
    env({ FAKE_MODE: 'exit' });
    await expect(call()).rejects.toThrow(/FAKE-EXIT-MESSAGE/);
  });

  it('reports a missing command as spawn', async () => {
    env({ FAKE_MODE: 'ok' });
    await expect(callClaude({ stage: 't', systemPrompt: 'S', userPrompt: 'U', schema, cwd: tmpdir() }, { ...s, claudeCommand: 'no-such-claude-cli-xyz' })).rejects.toMatchObject({ kind: 'spawn' });
  });

  it('logs every call', async () => {
    env({ FAKE_MODE: 'exit' });
    await call().catch(() => {});
    expect(readLastLogLine()).toMatchObject({ stage: 't', ok: false, errorKind: 'exit' });
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"answer":"y"}' });
    await call();
    expect(readLastLogLine()).toMatchObject({ stage: 't', ok: true, durationMs: expect.any(Number), at: expect.any(String) });
  });

  it('reads images with the Read tool from a fresh temp dir by default', async () => {
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"answer":"img"}' });
    const png = resolve('tests/fixtures/halves.png');
    await callClaude({ stage: 't', systemPrompt: 'S', userPrompt: 'Describe it.', schema, imagePaths: [png] }, s);
    const { argv, cwd } = readCall();
    expect(argAfter(argv, '--tools')).toBe('Read');
    expect(argAfter(argv, '--allowedTools')).toBe('Read');
    const prompt = argAfter(argv, '-p');
    const m = /Read the image file at this exact path: "([^"]+)"/.exec(prompt);
    expect(m).not.toBeNull();
    expect(m![1].startsWith('/')).toBe(true);
    expect(m![1].endsWith('halves.png')).toBe(true);
    expect(prompt).toContain('Describe it.');
    expect(cwd).not.toBe(process.cwd()); // never the project: it costs ~7x the tokens (toolchain findings)
  });

  it('never passes API credentials to the CLI', async () => {
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"answer":"k"}', ANTHROPIC_API_KEY: 'sk-test-not-real', ANTHROPIC_AUTH_TOKEN: 'tok-test-not-real' });
    await call();
    expect(readCall()).toMatchObject({ hasApiKey: false, hasAuthToken: false });
  });
});
