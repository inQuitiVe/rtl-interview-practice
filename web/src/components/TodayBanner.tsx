import type { ProblemSummary, ReviewPick, TodayPicks } from '../../../shared/types.ts';
import { relativeDay } from '../lib/relativeDay.ts';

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

export function TodayBanner({ problems, picks, now, onStart, starting }: {
  problems: ProblemSummary[]; picks: TodayPicks; now: number; onStart: (id: string) => void; starting: string | null;
}) {
  const find = (id: string | undefined) => problems.find((p) => p.meta.id === id);
  const newProblem = find(picks.newProblemId);
  const reviewProblem = find(picks.review?.problemId);
  const review = reviewProblem ? picks.review : undefined;
  const anyTried = problems.some((p) => p.attempts > 0);
  const button = (id: string, label: string) => (
    <button onClick={() => onStart(id)} disabled={starting !== null}>{starting === id ? 'Starting…' : label}</button>
  );
  const reason = review ? reasonLine(review) : null;
  return (
    <section className="today" aria-label="Today">
      <h1>Today</h1>
      <p className="today-sub">One you have never tried, one worth another pass.</p>
      <div className="today-picks">
        <div className="today-pick">
          <span className="today-label">New</span>
          {newProblem ? (
            <>
              <h3>{newProblem.meta.title}</h3>
              <p className="today-meta">{[cap(newProblem.meta.difficulty), newProblem.meta.tags.join(', ')].filter(Boolean).join(' · ')}</p>
              {button(newProblem.meta.id, 'Start')}
            </>
          ) : (
            <p className="today-empty">You have tried every problem</p>
          )}
        </div>
        <div className="today-pick">
          <span className="today-label">Review</span>
          {reviewProblem && review ? (
            <>
              <h3>{reviewProblem.meta.title}</h3>
              {reason && <p className="today-meta">{reason}</p>}
              <p className="today-meta">{`Last practiced ${relativeDay(review.lastPracticedAt, now)}`}</p>
              {button(reviewProblem.meta.id, 'Practice again')}
            </>
          ) : (
            <p className="today-empty">{anyTried ? 'Everything you have tried was practiced today' : 'Finish a problem to get a review pick'}</p>
          )}
        </div>
      </div>
    </section>
  );
}
