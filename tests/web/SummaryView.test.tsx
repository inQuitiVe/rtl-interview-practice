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
  };
}

describe('SummaryView', () => {
  it('summary shows flags, scores and observations', () => {
    render(<SummaryView view={doneView({ completedWithHints: true, appealed: false, overtime: true, observations: ['Missed the wrap case.'] })} />);
    ['Completed with hints', 'Overtime', 'Missed the wrap case.'].forEach((t) => expect(screen.getByText(t)).toBeTruthy());
    expect(screen.queryByText('Appealed')).toBeNull();
  });

  it('lists time, AI wait and score per phase, and the review and follow-up results', () => {
    render(<SummaryView view={doneView({ completedWithHints: false, appealed: true, overtime: false, observations: [] })} />);
    const wb = screen.getByRole('row', { name: /Whiteboard/ }).textContent!;
    ['05:00', '00:40', '4/5'].forEach((t) => expect(wb).toContain(t));
    expect(screen.getByText('Appealed')).toBeTruthy();
    expect(screen.queryByText('Overtime')).toBeNull();
    ['Clean pointer logic.', 'Covered the wrap.', 'Compare against DEPTH-1 explicitly.', 'Gray pointers.', '%Warning-WIDTH: x'].forEach((t) => expect(screen.getByText(t)).toBeTruthy());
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
