import { render, screen } from '@testing-library/react';
import type { Progress } from '../../shared/types.ts';
import { ProgressPanel } from '../../web/src/components/ProgressPanel.tsx';
import { summary } from './fixtures.ts';

const PROBLEMS = [
  summary('a', 'A', { standing: 'gold' }),
  summary('b', 'B', { standing: 'placed' }),
  summary('c', 'C', { standing: 'hot', meta: { difficulty: 'medium' } }),
  summary('d', 'D', { standing: 'placed', meta: { difficulty: 'medium' } }),
  summary('e', 'E', { meta: { difficulty: 'hard' } }),
];
const PROGRESS: Progress = {
  today: '2026-12-22', streakDays: 1, lastFinishedDay: '2026-12-22',
  days: Array.from({ length: 70 }, (_, i) => {
    const day = new Date(Date.UTC(2026, 9, 14 + i)).toISOString().slice(0, 10);
    return { day, finished: { '2026-12-18': 2, '2026-12-20': 1, '2026-12-21': 5 }[day] ?? 0 };
  }),
};

it('counts placed, gold and hot cells', () => {
  render(<ProgressPanel problems={PROBLEMS} progress={PROGRESS} />);
  const meter = screen.getByRole('img', { name: '3 of 5 placed, 1 gold, 1 hot' });
  expect([...meter.children].map((c) => [c.className, (c as HTMLElement).style.width])).toEqual([['gold', '20%'], ['placed', '40%'], ['hot', '20%']]);
  expect(screen.getByText('3 / 5 placed · 1 gold · 1 hot')).toBeTruthy();
});

it('counts by difficulty', () => {
  const { container } = render(<ProgressPanel problems={PROBLEMS} progress={PROGRESS} />);
  expect([...container.querySelectorAll('.by-difficulty li')].map((li) => li.textContent)).toEqual(['Easy 2 / 2', 'Medium 1 / 2', 'Hard 0 / 1']);
});

it('shades seventy days by finished sessions, the last one being today', () => {
  const { container } = render(<ProgressPanel problems={PROBLEMS} progress={PROGRESS} />);
  const days = [...container.querySelectorAll('.calendar i')];
  expect(days).toHaveLength(70);
  expect(screen.getByTitle('2026-12-18: 2 sessions').className).toContain('n2');
  expect(screen.getByTitle('2026-12-20: 1 session').className).toContain('n1');
  expect(screen.getByTitle('2026-12-21: 5 sessions').className).toContain('n3');
  expect(screen.getByTitle('2026-12-19: 0 sessions').className).toContain('n0');
  expect(days[69].classList.contains('today')).toBe(true);
  expect(container.querySelectorAll('.today')).toHaveLength(1);
});

it('shows the meter alone while the calendar is missing', () => {
  const { container } = render(<ProgressPanel problems={PROBLEMS} />);
  expect(screen.getByText('3 / 5 placed · 1 gold · 1 hot')).toBeTruthy();
  expect(container.querySelector('.calendar')).toBeNull();
});
