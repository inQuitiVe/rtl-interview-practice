import { render, screen } from '@testing-library/react';
import type { SessionView } from '../../shared/types.ts';
import { SummaryView } from '../../web/src/components/SummaryView.tsx';

function doneView(o: { completedWithHints: boolean; appealed: boolean; overtime: boolean; observations: string[] }): SessionView {
  return {
    state: {
      id: '2026-12-07T100000_mini', problemId: 'mini', createdAt: '2026-12-07T10:00:00Z', phase: 'done', events: [],
      whiteboard: { round: 2, passed: true, completedWithHints: o.completedWithHints, appealed: o.appealed, visibleHints: [], revealedPoints: [], missingPlus: ['storage-tradeoff'], observations: o.observations },
      rtl: { attempts: 3, passed: true, lastPassingFile: 'rtl-attempt-3.sv', lintWarnings: ['%Warning-WIDTH: x'] },
      review: { score: 4, comments: 'Clean pointer logic.', met: [], unmet: [] },
      followups: [
        { id: '01-async', type: 'code', attempts: 2, passed: true, notes: 'Gray pointers.' },
        { id: '02-np2', type: 'discussion', attempts: 1, passed: true, score: 3, feedback: 'Covered the wrap.', referencePoints: ['Compare against DEPTH-1 explicitly.'] },
      ],
    },
    problem: { meta: { id: 'mini', title: 'Mini FIFO', difficulty: 'easy', tags: [], companies: [], suggestedMinutes: 30, topModule: 'm', block: 'logic', mark: 'X' }, statement: '', followupCount: 2 },
    times: {
      byPhase: { whiteboard: { activeMs: 300_000, aiWaitMs: 40_000 }, rtl: { activeMs: 900_000, aiWaitMs: 0 } },
      totalActiveMs: 1_900_000, overtime: o.overtime, pausedForAi: false, computedAt: 0,
    },
    scores: { whiteboard: 4, rtl: 3, review: 4, followups: [4, 3] },
    selfGraded: false,
  };
}

describe('SummaryView', () => {
  it('summary shows flags, scores and observations', () => {
    render(<SummaryView view={doneView({ completedWithHints: true, appealed: false, overtime: true, observations: ['Missed the wrap case.'] })} />);
    ['Completed with hints', 'Overtime', 'Missed the wrap case.'].forEach((t) => expect(screen.getByText(t)).toBeTruthy());
    expect(screen.queryByText('Appealed')).toBeNull();
  });

  it('lists time, grading time and score per phase, and the review and follow-up results', () => {
    render(<SummaryView view={doneView({ completedWithHints: false, appealed: true, overtime: false, observations: [] })} />);
    const wb = screen.getByRole('row', { name: /Whiteboard/ }).textContent!;
    ['05:00', '00:40', '4/5'].forEach((t) => expect(wb).toContain(t));
    expect(screen.getByText('Appealed')).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Grading' })).toBeTruthy();
    expect(screen.queryByText(/self-checked/i)).toBeNull();
    expect(screen.queryByText('Points missed')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Reviewer observations' })).toBeTruthy();
    expect(screen.queryByText('Overtime')).toBeNull();
    ['Clean pointer logic.', 'Covered the wrap.', 'Compare against DEPTH-1 explicitly.', 'Gray pointers.', '%Warning-WIDTH: x'].forEach((t) => expect(screen.getByText(t)).toBeTruthy());
  });

  it('marks self-checked phases and lists the points left unticked', () => {
    const v = doneView({ completedWithHints: true, appealed: false, overtime: false, observations: [] });
    v.state.whiteboard = { ...v.state.whiteboard, selfChecked: true, revealedPoints: ['Full and empty flags'] };
    v.state.review = { score: 3, comments: '', met: [], unmet: ['reset'], selfChecked: true, missed: ['Reset is synchronous'] };
    // Every point ticked: nothing to list.
    v.state.followups[1] = { ...v.state.followups[1], feedback: undefined, selfChecked: true, missed: [] };
    const { container } = render(<SummaryView view={v} />);
    // A self-checked review has no comments, so it gets no paragraph for them.
    expect([...container.querySelectorAll('p')].filter((p) => !p.textContent)).toEqual([]);
    expect(screen.getAllByText('Self-checked')).toHaveLength(1);
    expect(screen.getByRole('row', { name: /^Whiteboard/ }).textContent).toContain('2 rounds · self-checked');
    expect(screen.getByRole('row', { name: /^Code review/ }).textContent).toContain('self-checked');
    expect(screen.getByRole('row', { name: /^Follow-up 2/ }).textContent).toContain('discussion · self-checked');
    expect(screen.getByRole('row', { name: /^Follow-up 1/ }).textContent).not.toContain('self-checked');
    // One heading for the whiteboard and one for the review.
    expect(screen.getAllByRole('heading', { name: 'Points missed' })).toHaveLength(2);
    ['Full and empty flags', 'Reset is synchronous'].forEach((t) => expect(screen.getByText(t)).toBeTruthy());
    expect(screen.queryByText('Reviewer observations')).toBeNull();
  });

  it('a self-checked discussion lists its missed points, and an earlier AI round keeps its observations', () => {
    const v = doneView({ completedWithHints: false, appealed: false, overtime: false, observations: ['Missed the wrap case.'] });
    v.state.whiteboard = { ...v.state.whiteboard, selfChecked: true };
    v.state.followups[1] = { ...v.state.followups[1], feedback: undefined, referencePoints: undefined, selfChecked: true, missed: ['Gray code the pointers'] };
    render(<SummaryView view={v} />);
    expect(screen.getAllByText('Self-checked')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Points missed' })).toBeTruthy();
    expect(screen.getByText('Gray code the pointers')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Reviewer observations' })).toBeTruthy();
    expect(screen.getByText('Missed the wrap case.')).toBeTruthy();
  });

  it('shows Gave up for given-up phases, a skipped code review and the gave-up flags', () => {
    const v = doneView({ completedWithHints: false, appealed: false, overtime: false, observations: [] });
    v.state.rtl = { ...v.state.rtl, passed: false, gaveUp: true };
    v.state.review = undefined;
    v.state.followups[0] = { ...v.state.followups[0], passed: false, gaveUp: true };
    v.scores = { whiteboard: 4, followups: [undefined, 3] };
    render(<SummaryView view={v} />);
    expect(screen.getByRole('row', { name: /^RTL/ }).textContent).toContain('Gave up');
    expect(screen.getByRole('row', { name: /^Follow-up 1/ }).textContent).toContain('Gave up');
    expect(screen.getByRole('row', { name: /Code review/ }).textContent).toContain('Skipped');
    ['Gave up (RTL)', 'Gave up (Follow-up 1)'].forEach((t) => expect(screen.getByText(t)).toBeTruthy());
  });
});
