import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ActionDock, ActionDockProvider, DockActions } from '../../web/src/components/ActionDock.tsx';

it('without a provider the buttons stay in place', () => {
  render(<section aria-label="Phase"><DockActions><button>Run</button></DockActions></section>);
  expect(within(screen.getByRole('region', { name: 'Phase' })).getByRole('button', { name: 'Run' })).toBeTruthy();
});

it('inside a provider the buttons move to the dock, beside what the mascot says', async () => {
  const onRun = vi.fn();
  render(
    <ActionDockProvider>
      <section aria-label="Phase"><DockActions><button onClick={onRun}>Run</button></DockActions></section>
      <ActionDock pose="standing" lines={['First hint', 'Second hint']} />
    </ActionDockProvider>,
  );
  const dock = within(screen.getByRole('group', { name: 'Session actions' }));
  await userEvent.click(dock.getByRole('button', { name: 'Run' }));
  expect(onRun).toHaveBeenCalledTimes(1);
  expect(within(screen.getByRole('region', { name: 'Phase' })).queryByRole('button')).toBeNull();
  expect([...screen.getByRole('status').children].map((p) => p.textContent)).toEqual(['First hint', 'Second hint']);
});

it('draws a different sea lion for each pose', () => {
  const drawings = (['standing', 'thinking', 'asleep', 'pleased'] as const).map((pose) => {
    const { container, unmount } = render(<ActionDockProvider><ActionDock pose={pose} lines={[]} /></ActionDockProvider>);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    const html = svg.innerHTML;
    unmount();
    return html;
  });
  expect(new Set(drawings).size).toBe(4);
});

it('the pose does not take the look of the standing mark', () => {
  const { container } = render(<ActionDockProvider><ActionDock pose="standing" lines={[]} /></ActionDockProvider>);
  expect([...container.querySelector('svg')!.classList]).toEqual(['mascot', 'pose-standing']);
});

it('draws no speech bubble when there is nothing to say', () => {
  const { container } = render(<ActionDockProvider><ActionDock pose="standing" lines={[]} /></ActionDockProvider>);
  expect(container.querySelector('.say')!.className).toContain('quiet');
  expect(screen.getByRole('status').textContent).toBe('');
});
