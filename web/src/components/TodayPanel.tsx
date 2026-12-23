import type { ReactNode } from 'react';
import type { ProblemSummary, ReviewPick, TodayPicks } from '../../../shared/types.ts';
import { relativeDay } from '../lib/relativeDay.ts';
import { ProblemActions } from './ProblemActions.tsx';

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

function reasonLine(r: ReviewPick): string | null {
  switch (r.reason) {
    case 'rtl-gave-up': return 'Last time: gave up on the RTL';
    case 'rtl-not-passed': return 'Last time: the RTL never passed';
    case 'followup-gave-up': return 'Last time: gave up on a follow-up';
    case 'whiteboard-help': return 'Last time: the whiteboard needed hints or an appeal';
    case 'scores': return r.averageScore === undefined ? null : `Last time: average score ${r.averageScore.toFixed(1)} / 5`;
  }
}

interface Props {
  problems: ProblemSummary[]; picks: TodayPicks; now: number; starting: string | null;
  onStart: (problemId: string) => void; onResume: (sessionId: string) => void;
}

/** The two picks of the day: a problem not finished yet, and one worth another pass. */
export function TodayPanel({ problems, picks, now, ...actions }: Props) {
  const find = (id: string | undefined) => problems.find((p) => p.meta.id === id);
  const next = find(picks.newProblemId);
  const again = find(picks.review?.problemId);
  const review = again && picks.review;
  const reason = review && reasonLine(review);
  const anyFinished = problems.some((p) => p.finishedSessions > 0);

  const row = (kind: string, label: string, problem: ProblemSummary | undefined, lines: ReactNode, empty: string) => (
    <div className={`pick ${kind}`}>
      <span className="label">{label}</span>
      {problem ? (
        <div className="pick-body">
          <div>
            <h3>{problem.meta.title}</h3>
            {lines}
          </div>
          <ProblemActions problem={problem} {...actions} />
        </div>
      ) : (
        <p className="muted">{empty}</p>
      )}
    </div>
  );

  return (
    <section className="card panel" aria-label="Today">
      <h2>Today</h2>
      {row('next', 'Next up', next, next && <p>{[cap(next.meta.difficulty), next.meta.tags.join(', ')].filter(Boolean).join(' · ')}</p>, 'You have tried every problem')}
      {row(
        review?.standing === 'hot' ? 'hot' : 'review',
        review?.standing === 'hot' ? 'Hot spot' : 'Review',
        again,
        review && (
          <>
            {reason && <p>{reason}</p>}
            <p>{`Last practiced ${relativeDay(review.lastPracticedAt, now)}`}</p>
          </>
        ),
        anyFinished ? 'Everything you have tried was practiced today' : 'Finish a problem to get a review pick',
      )}
    </section>
  );
}
