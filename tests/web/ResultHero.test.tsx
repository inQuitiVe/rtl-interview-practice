import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ResultHero } from '../../web/src/components/ResultHero.tsx';
import { summary } from './fixtures.ts';
import { finishedView, run } from './resultView.ts';

const PROBLEMS = (['gold', 'placed', 'placed', 'hot', 'unplaced'] as const).map((standing, i) => summary(`p${i}`, `P${i}`, { standing }));
const SESSIONS = [run('S1', 13, 1_681_000), run('S2', 8, 2_549_000), run('S3', 19, 60_000, { phase: 'rtl' }), run('S9', 14, 1_000, { problemId: 'other' })];

const hero = (over: Partial<Parameters<typeof ResultHero>[0]> = {}) => {
  const onAgain = vi.fn();
  render(<MemoryRouter><ResultHero view={finishedView()} sessions={SESSIONS} problems={PROBLEMS} starting={false} onAgain={onAgain} {...over} /></MemoryRouter>);
  return onAgain;
};
const region = (name: string) => within(screen.getByRole('region', { name }));

it('stamps the session and says what it did to the die', () => {
  hero();
  expect(screen.getByText('PLACED')).toBeTruthy();
  expect(screen.getByRole('heading', { level: 1, name: 'Round-Robin Arbiter' })).toBeTruthy();
  expect(screen.getByText('One cell placed on your die. 3 of 5.')).toBeTruthy();
  for (const text of ['ARBITRATION', 'medium', '2026-12-13']) expect(region('Result').getByText(text)).toBeTruthy();
});

it('shows time, average and runs as tiles', () => {
  hero();
  const tile = (name: string) => screen.getByRole('group', { name }).textContent;
  expect(tile('Time')).toContain('28:01');
  expect(tile('Time')).toContain('of 30 min');
  expect(tile('Average score')).toContain('3.5 / 5');
  expect(tile('Average score')).toContain('ARCH: 4 · RTL: 4 · SIGN-OFF: 4 · ECO 1: 2');
  expect(tile('Testbench runs')).toContain('2');
  expect(tile('Testbench runs')).toContain('lint clean');
});

it('counts lint warnings, and does not claim clean lint for RTL that never passed', () => {
  const view = finishedView({ state: { rtl: { attempts: 3, passed: true, lintWarnings: ['a', 'b'] } } });
  const { unmount } = render(<MemoryRouter><ResultHero view={view} sessions={[]} problems={PROBLEMS} starting={false} onAgain={vi.fn()} /></MemoryRouter>);
  expect(screen.getByRole('group', { name: 'Testbench runs' }).textContent).toContain('2 lint warnings');
  unmount();
  hero({ view: finishedView({ standing: 'hot', state: { rtl: { attempts: 3, passed: false, gaveUp: true, lintWarnings: [] } } }) });
  expect(screen.getByRole('group', { name: 'Testbench runs' }).textContent).toContain('not passed');
});

it('says where the time went, phase by phase', () => {
  hero();
  expect(screen.getByRole('img', { name: 'Whiteboard 12:56, RTL 04:58, Code review 00:04, Follow-up 1 10:03' })).toBeTruthy();
  const rows = screen.getAllByRole('listitem').filter((li) => li.closest('.time-rows'));
  expect(rows).toHaveLength(4);
  expect(rows[0].textContent).toBe('Whiteboard1 round · appealed · grading 00:2012:56');
  expect(rows[1].textContent).toBe('RTL2 testbench runs04:58');
  expect(rows[2].textContent).toBe('Code reviewgrading 00:1000:04');
  expect(rows[3].textContent).toBe('Follow-up 1discussion · grading 00:0810:03');
  expect(within(rows[3]).getByRole('img', { name: '2 of 5' })).toBeTruthy();
});

it('marks the phases the user checked themself', () => {
  const { whiteboard, review } = finishedView().state;
  hero({ view: finishedView({ state: { whiteboard: { ...whiteboard, appealed: false, completedWithHints: true, selfChecked: true }, review: { ...review, selfChecked: true } } }) });
  const rows = screen.getAllByRole('listitem').filter((li) => li.closest('.time-rows'));
  expect(rows[0].textContent).toBe('Whiteboard1 round · points missed · self-checked · grading 00:2012:56');
  expect(rows[2].textContent).toBe('Code reviewself-checked · grading 00:1000:04');
  expect(rows[3].textContent).toBe('Follow-up 1discussion · grading 00:0810:03');
});

it('a skipped review and a given-up RTL say so', () => {
  const view = finishedView({ standing: 'hot', state: { rtl: { attempts: 1, passed: false, gaveUp: true, lintWarnings: [] } }, scores: { whiteboard: 4, followups: [2] } });
  delete view.times.byPhase.review;
  hero({ view });
  const texts = screen.getAllByRole('listitem').map((li) => li.textContent);
  expect(texts).toContain('RTLgave up · 1 testbench run04:58');
  expect(texts).toContain('Code reviewskipped—');
  expect(screen.getByText('HOT SPOT')).toBeTruthy();
  expect(screen.getByText('Not placed: this cell is a hot spot. 3 of 5 placed.')).toBeTruthy();
});

it('a given-up follow-up has no score', () => {
  const followups = [{ id: '01-a', type: 'code', attempts: 0, passed: false, gaveUp: true }, { id: '02-b', type: 'discussion', attempts: 1, passed: true, score: 1 }];
  hero({ view: finishedView({ standing: 'hot', misses: ['followup-gave-up', 'low-average'], state: { followups }, scores: { whiteboard: 4, rtl: 2, review: 3, followups: [undefined, 1] } }) });
  const row = screen.getAllByRole('listitem').find((li) => li.textContent!.startsWith('Follow-up 1gave up'))!;
  expect(within(row).getByRole('img', { name: 'no score' })).toBeTruthy();
  expect(screen.getByRole('group', { name: 'Average score' }).textContent).toContain('ARCH: 4 · RTL: 2 · SIGN-OFF: 3 · ECO 2: 1');
});

it('sets this run against the other finished ones, oldest first', () => {
  hero();
  const runs = region('You vs. you').getAllByRole('listitem');
  expect(runs.map((li) => li.textContent)).toEqual(['2026-12-0842:29', '2026-12-1328:01this run · best']);
  expect(runs[1].className).toContain('best');
  expect(runs[0].className).not.toContain('best');
  expect((runs[0].querySelector('.bar') as HTMLElement).style.width).toBe('100%');
  expect(screen.getByRole('status').textContent).toBe('Your fastest run, 14:28 ahead of the next.');
});

it('says what keeps the cell from gold, and nothing when it is gold', () => {
  const { unmount } = render(<MemoryRouter><ResultHero view={finishedView({ standing: 'gold', misses: [] })} sessions={SESSIONS} problems={PROBLEMS} starting={false} onAgain={vi.fn()} /></MemoryRouter>);
  expect(screen.queryByText('What keeps this cell from gold')).toBeNull();
  expect(screen.getByText('GOLD')).toBeTruthy();
  unmount();
  hero();
  expect(region('What keeps this cell from gold').getAllByRole('listitem').map((li) => li.textContent)).toEqual([
    'The whiteboard passed on an appeal.', 'Average score 3.5 is under 4.0: Follow-up 1 2/5.',
  ]);
});

it('an earlier run keeps its stamp but does not speak for the cell as it is now', () => {
  const problems = [...PROBLEMS, summary('rr', 'Round-Robin Arbiter', { standing: 'gold' })];
  hero({ view: finishedView({ standing: 'hot' }), sessions: [...SESSIONS, run('S4', 20, 1_500_000)], problems });
  expect(screen.getByText('HOT SPOT')).toBeTruthy();
  expect(screen.getByText('An earlier run: the cell is gold now. 4 of 6 placed.')).toBeTruthy();
  expect(screen.queryByText(/this cell is a hot spot/)).toBeNull();
  expect(screen.queryByText('What keeps this cell from gold')).toBeNull();
  expect(region('What kept this run from gold').getAllByRole('listitem')).toHaveLength(2);
});

it('leads back to the floorplan and starts the problem again', async () => {
  const onAgain = hero();
  expect(screen.getByRole('link', { name: 'Back to the floorplan' }).getAttribute('href')).toBe('/');
  await userEvent.click(screen.getByRole('button', { name: 'Practice again' }));
  expect(onAgain).toHaveBeenCalledTimes(1);
});

it('still shows the session when the lists could not load', () => {
  hero({ sessions: null, problems: null });
  expect(screen.getByText('PLACED')).toBeTruthy();
  expect(screen.queryByText(/on your die/)).toBeNull();
  expect(screen.queryByRole('region', { name: 'You vs. you' })).toBeNull();
});
