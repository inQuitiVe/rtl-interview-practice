import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadSettings } from '../../server/config.ts';
import { CLAUDE_MODELS, GraderChoiceError, createGraderStore, listCodexModels } from '../../server/judge/grader.ts';

const settings = () => ({
  ...loadSettings(),
  model: 'sonnet',
  codexCommand: 'tests/fixtures/fake-codex.mjs',
  graderFile: join(mkdtempSync(join(tmpdir(), 'grader-')), 'grader.local.json'),
});

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

describe('listCodexModels', () => {
  it('codex models come from debug models, visible only', async () => {
    expect(await listCodexModels(settings())).toEqual([
      { provider: 'codex', model: 'gpt-test-luna', label: 'GPT-Test-Luna' },
      { provider: 'codex', model: 'gpt-test-terra', label: 'GPT-Test-Terra' },
    ]);
  });

  it('codex list is empty when the command fails', async () => {
    process.env.FAKE_MODELS = 'fail';
    expect(await listCodexModels(settings())).toEqual([]);
    expect(await listCodexModels({ ...settings(), codexCommand: 'no-such-codex-cli-xyz' })).toEqual([]);
  });

  it('codex list is empty when the catalog is not the expected shape', async () => {
    process.env.FAKE_MODELS = '{"nope":1}';
    expect(await listCodexModels(settings())).toEqual([]);
  });
});

describe('createGraderStore', () => {
  it('default choice is claude with the settings model, or the self-check when none is named', async () => {
    const s = settings();
    expect(createGraderStore(s).current()).toEqual({ provider: 'claude', model: 'sonnet' });
    expect(createGraderStore({ ...s, model: 'opus' }).current()).toEqual({ provider: 'claude', model: 'opus' });
    expect(createGraderStore({ ...s, model: null }).current()).toEqual({ provider: 'self', model: 'self-check' });
  });

  it('info lists the self-check, then the Claude models, then the Codex models', async () => {
    const info = await createGraderStore(settings()).info();
    expect(info.current).toEqual({ provider: 'claude', model: 'sonnet' });
    expect(info.models.map((m) => `${m.provider}:${m.model}`)).toEqual([
      'self:self-check', 'claude:opus', 'claude:sonnet', 'claude:haiku', 'codex:gpt-test-luna', 'codex:gpt-test-terra',
    ]);
    expect(CLAUDE_MODELS.find((m) => m.model === 'sonnet')?.label).toBe('Sonnet');
  });

  it('choose saves to graderFile and a new store reads it back', async () => {
    const s = settings();
    const info = await createGraderStore(s).choose({ provider: 'codex', model: 'gpt-test-luna' });
    expect(info.current).toEqual({ provider: 'codex', model: 'gpt-test-luna' });
    expect(JSON.parse(readFileSync(s.graderFile, 'utf8'))).toEqual({ provider: 'codex', model: 'gpt-test-luna' });
    expect(createGraderStore(s).current()).toEqual({ provider: 'codex', model: 'gpt-test-luna' });
  });

  it('the self-check can be chosen and is read back, though the settings name a model', async () => {
    const s = settings();
    await createGraderStore(s).choose({ provider: 'self', model: 'self-check' });
    expect(JSON.parse(readFileSync(s.graderFile, 'utf8'))).toEqual({ provider: 'self', model: 'self-check' });
    expect(createGraderStore(s).current()).toEqual({ provider: 'self', model: 'self-check' });
  });

  it('a saved Codex choice wins over the default', async () => {
    const s = { ...settings(), model: null };
    await createGraderStore(s).choose({ provider: 'codex', model: 'gpt-test-luna' });
    expect(createGraderStore(s).current()).toEqual({ provider: 'codex', model: 'gpt-test-luna' });
  });

  it('choose rejects a model not offered and keeps the old choice', async () => {
    const s = settings();
    const store = createGraderStore(s);
    await expect(store.choose({ provider: 'codex', model: 'gpt-nope' })).rejects.toBeInstanceOf(GraderChoiceError);
    await expect(store.choose({ provider: 'claude', model: 'gpt-test-luna' })).rejects.toBeInstanceOf(GraderChoiceError);
    expect(store.current()).toEqual({ provider: 'claude', model: 'sonnet' });
    expect(existsSync(s.graderFile)).toBe(false);
  });

  it('a saved choice that is not offered any more is still the current one', async () => {
    const s = settings();
    await createGraderStore(s).choose({ provider: 'codex', model: 'gpt-test-terra' });
    process.env.FAKE_MODELS = 'fail';
    const info = await createGraderStore(s).info();
    expect(info.current).toEqual({ provider: 'codex', model: 'gpt-test-terra' });
    expect(info.models.some((m) => m.provider === 'codex')).toBe(false);
  });

  it('an unreadable grader file falls back to the default', () => {
    const s = { ...settings(), graderFile: 'tests/fixtures/fake-codex.mjs' };
    expect(createGraderStore(s).current()).toEqual({ provider: 'claude', model: 'sonnet' });
    expect(createGraderStore({ ...s, model: null }).current()).toEqual({ provider: 'self', model: 'self-check' });
  });
});
