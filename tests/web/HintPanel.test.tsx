import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { WhiteboardState } from '../../shared/types.ts';
import { HintPanel } from '../../web/src/components/HintPanel.tsx';

const wb0: WhiteboardState = { round: 0, passed: false, completedWithHints: false, appealed: false, visibleHints: [], revealedPoints: [], missingPlus: [], observations: [] };

describe('HintPanel', () => {
  it('hint panel shows round, hints, and the appeal button', async () => {
    const onAppeal = vi.fn();
    render(<HintPanel wb={{ ...wb0, round: 2, visibleHints: [{ pointId: 'A', text: 'Think about wrap-around.' }] }} onAppeal={onAppeal} />);
    expect(screen.getByText('Round 2 of 3')).toBeTruthy();
    expect(screen.getByText('Think about wrap-around.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Appeal' }));
    expect(onAppeal).toHaveBeenCalled();
  });

  it('revealed points replace the appeal button', () => {
    render(<HintPanel wb={{ ...wb0, round: 3, completedWithHints: true, revealedPoints: ['Full and empty are told apart'] }} onAppeal={() => {}} />);
    expect(screen.getByText('Missing points')).toBeTruthy();
    expect(screen.getByText('Full and empty are told apart')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Appeal' })).toBeNull();
  });

  it('after a self-checked round lists the questions and offers no appeal', () => {
    render(<HintPanel wb={{ ...wb0, round: 1, selfChecked: true, visibleHints: [{ pointId: 'A', text: 'Where does the word go?' }] }} onAppeal={() => {}} />);
    expect(screen.getByText('Revise the plan with these questions in mind:')).toBeTruthy();
    expect(screen.getByText('Where does the word go?')).toBeTruthy();
    expect(screen.queryByText(/appeal/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Appeal' })).toBeNull();
  });

  it('offers no appeal against AI hints once the user grades', () => {
    render(<HintPanel wb={{ ...wb0, round: 1, visibleHints: [{ pointId: 'A', text: 'Think.' }] }} onAppeal={() => {}} selfGraded />);
    expect(screen.getByText('Not yet. Revise the plan with these hints in mind:')).toBeTruthy();
    expect(screen.queryByText(/appeal/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Appeal' })).toBeNull();
  });

  it('comes into view with every graded round, since Submit is pressed far below it', () => {
    const into = vi.spyOn(Element.prototype, 'scrollIntoView');
    const { container, rerender } = render(<HintPanel wb={wb0} onAppeal={() => {}} />);
    expect(into).not.toHaveBeenCalled();
    const graded = (round: number) => <HintPanel wb={{ ...wb0, round, visibleHints: [{ pointId: 'A', text: 'Think.' }] }} onAppeal={() => {}} />;
    rerender(graded(1));
    expect(into).toHaveBeenLastCalledWith({ block: 'nearest' });
    expect(into.mock.contexts.at(-1)).toBe(container.querySelector('.hints'));
    rerender(graded(1)); // the same round
    expect(into).toHaveBeenCalledTimes(1);
    rerender(graded(2));
    expect(into).toHaveBeenCalledTimes(2);
    into.mockRestore();
  });

  it('shows nothing before the first round', () => {
    const { container } = render(<HintPanel wb={wb0} onAppeal={() => {}} />);
    expect(container.textContent).toBe('');
  });
});
