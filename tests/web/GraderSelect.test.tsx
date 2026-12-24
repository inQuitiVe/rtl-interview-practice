import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { GraderInfo } from '../../shared/types.ts';
import { ApiError, api } from '../../web/src/api.ts';
import { GraderSelect } from '../../web/src/components/GraderSelect.tsx';

const MODELS: GraderInfo['models'] = [
  { provider: 'self', model: 'self-check', label: 'No AI (self-check)' },
  { provider: 'claude', model: 'fable', label: 'Fable' },
  { provider: 'claude', model: 'sonnet', label: 'Sonnet' },
  { provider: 'codex', model: 'gpt-test-luna', label: 'GPT-Test-Luna' },
];
const info = (current: GraderInfo['current'], models = MODELS): GraderInfo => ({ current, models });

afterEach(() => {
  vi.restoreAllMocks();
});

const select = () => screen.findByRole('combobox', { name: 'Grader' }) as Promise<HTMLSelectElement>;

it('shows the current grader with Claude and Codex groups', async () => {
  vi.spyOn(api, 'grader').mockResolvedValue(info({ provider: 'claude', model: 'sonnet' }));
  render(<GraderSelect />);
  const s = await select();
  expect(s.value).toBe('claude:sonnet');
  const claude = within(s).getByRole('group', { name: 'Claude' });
  expect(within(claude).getAllByRole('option').map((o) => o.textContent)).toEqual(['Claude · Fable', 'Claude · Sonnet']);
  const codex = within(s).getByRole('group', { name: 'Codex' });
  expect(within(codex).getAllByRole('option').map((o) => o.textContent)).toEqual(['Codex · GPT-Test-Luna']);
});

it('choosing a model saves it', async () => {
  vi.spyOn(api, 'grader').mockResolvedValue(info({ provider: 'claude', model: 'sonnet' }));
  const choose = vi.spyOn(api, 'chooseGrader').mockResolvedValue(info({ provider: 'codex', model: 'gpt-test-luna' }));
  render(<GraderSelect />);
  await userEvent.selectOptions(await select(), 'codex:gpt-test-luna');
  expect(choose).toHaveBeenCalledWith({ provider: 'codex', model: 'gpt-test-luna' });
  await waitFor(async () => expect((await select()).value).toBe('codex:gpt-test-luna'));
});

it('offers No AI first, outside the groups', async () => {
  vi.spyOn(api, 'grader').mockResolvedValue(info({ provider: 'claude', model: 'sonnet' }));
  render(<GraderSelect />);
  const [first] = within(await select()).getAllByRole('option');
  expect(first.textContent).toBe('No AI (self-check)');
  expect(first.parentElement!.tagName).toBe('SELECT');
});

it('tells the page once after a choice was saved', async () => {
  vi.spyOn(api, 'grader').mockResolvedValue(info({ provider: 'claude', model: 'sonnet' }));
  const choose = vi.spyOn(api, 'chooseGrader').mockResolvedValue(info({ provider: 'self', model: 'self-check' }));
  const changed = vi.fn();
  render(<GraderSelect onGraderChange={changed} />);
  await userEvent.selectOptions(await select(), 'self:self-check');
  expect(choose).toHaveBeenCalledWith({ provider: 'self', model: 'self-check' });
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
});

it('a saved model no longer offered shows as unavailable', async () => {
  vi.spyOn(api, 'grader').mockResolvedValue(info({ provider: 'codex', model: 'gpt-old' }, MODELS.filter((m) => m.provider === 'claude')));
  render(<GraderSelect />);
  const s = await select();
  expect(s.value).toBe('codex:gpt-old');
  expect(within(s).getByRole('option', { name: 'Codex · gpt-old (unavailable)' })).toBeTruthy();
  const codex = within(s).getByRole('group', { name: 'Codex' });
  const none = within(codex).getByRole('option', { name: 'No Codex models found' }) as HTMLOptionElement;
  expect(none.disabled).toBe(true);
});

it('a failed save shows the error and keeps the old choice', async () => {
  vi.spyOn(api, 'grader').mockResolvedValue(info({ provider: 'claude', model: 'sonnet' }));
  vi.spyOn(api, 'chooseGrader').mockRejectedValue(new ApiError(400, 'codex model "gpt-test-luna" is not offered'));
  const changed = vi.fn();
  render(<GraderSelect onGraderChange={changed} />);
  await userEvent.selectOptions(await select(), 'codex:gpt-test-luna');
  expect((await screen.findByRole('alert')).textContent).toContain('is not offered');
  expect((await select()).value).toBe('claude:sonnet');
  expect(changed).not.toHaveBeenCalled();
});

it('shows nothing but a note when the grader cannot be loaded', async () => {
  vi.spyOn(api, 'grader').mockRejectedValue(new ApiError(500, 'boom'));
  render(<GraderSelect />);
  expect((await screen.findByRole('alert')).textContent).toContain('boom');
  expect(screen.queryByRole('combobox')).toBeNull();
});
