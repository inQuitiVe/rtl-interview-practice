import { averageOf, GOLD_AVERAGE } from '../../../shared/scores.ts';
import type { PhaseKey, SessionState, SessionSummary, SessionView, Standing } from '../../../shared/types.ts';
import { phaseSegments, type PhaseSegment } from './phases.ts';
import { standingLabel } from './standing.ts';
import { formatElapsed } from './timer.ts';

const STAMPS: Record<Standing, string> = { gold: 'GOLD', placed: 'PLACED', hot: 'HOT SPOT', unplaced: 'NOT PLACED' };
export const stampText = (s: Standing): string => STAMPS[s];

/** What this session did to the die. `placed` counts gold cells too. */
export function placedLine(standing: Standing, placed: number, total: number): string {
  if (standing === 'gold') return `A golden cell. ${placed} of ${total} placed.`;
  if (standing === 'placed') return `One cell placed on your die. ${placed} of ${total}.`;
  return `Not placed: this cell is a hot spot. ${placed} of ${total} placed.`;
}

/** The same line for a run that a later one has followed: the cell's standing is no longer this run's. */
export const earlierLine = (now: Standing, placed: number, total: number): string =>
  `An earlier run: the cell is ${standingLabel(now)} now. ${placed} of ${total} placed.`;

/** The score of one phase, if it has one. A follow-up without a score arrives as null: JSON has no undefined. */
export function scoreOf({ scores }: SessionView, key: PhaseKey): number | undefined {
  if (key === 'whiteboard' || key === 'rtl' || key === 'review') return scores[key];
  return key.startsWith('followup-') ? scores.followups[Number(key.slice('followup-'.length))] ?? undefined : undefined;
}

/** Such a score is the user's own word, so the pages after the session say so. The testbench alone judges code. */
export function wasSelfChecked(state: SessionState, key: PhaseKey): boolean {
  if (key === 'whiteboard') return !!state.whiteboard.selfChecked;
  if (key === 'review') return !!state.review?.selfChecked;
  return key.startsWith('followup-') && !!state.followups[Number(key.slice('followup-'.length))]?.selfChecked;
}

export const scoredPhases = (view: SessionView): (PhaseSegment & { score: number })[] =>
  phaseSegments(view).flatMap((s) => {
    const score = scoreOf(view, s.key);
    return score === undefined ? [] : [{ ...s, score }];
  });

/** One line for each part of the gold rule the session missed, in the order the server lists them. */
export function goldMissLines(view: SessionView): string[] {
  const { whiteboard, followups } = view.state;
  return (view.result?.goldMisses ?? []).flatMap((miss): string[] => {
    switch (miss) {
      case 'rtl-not-passed':
        return ['The RTL did not pass.'];
      case 'followup-gave-up':
        return followups.flatMap((f, i) => (f.gaveUp ? [`Follow-up ${i + 1} was given up.`] : []));
      case 'overtime':
        return [`Over the suggested ${view.problem.meta.suggestedMinutes} minutes (${formatElapsed(view.times.totalActiveMs)}).`];
      case 'whiteboard-help':
        if (whiteboard.appealed) return ['The whiteboard passed on an appeal.'];
        return [whiteboard.completedWithHints ? 'The whiteboard missed a must point.' : 'The whiteboard did not pass.'];
      case 'low-average': {
        const average = averageOf(view.scores);
        if (average === undefined) return ['No phase has a score.'];
        const low = scoredPhases(view).filter((s) => s.score < GOLD_AVERAGE).map((s) => `${s.name} ${s.score}/5`);
        return [`Average score ${average.toFixed(1)} is under ${GOLD_AVERAGE.toFixed(1)}: ${low.join(', ')}.`];
      }
    }
  });
}

/** Whether a run counts for the best time: finished, and with no phase given up. */
export const countsForBest = (s: SessionSummary): boolean => s.phase === 'done' && !s.flags.some((f) => f.startsWith('gave-up-'));

/** How long this run took against the other finished runs of its problem. `sessions` holds that problem's only. */
export function versusLine(sessions: SessionSummary[], id: string): string {
  const mine = sessions.find((s) => s.id === id);
  if (!mine) return '';
  if (!countsForBest(mine)) return 'A given-up phase keeps this run out of your best times.';
  const others = sessions.filter((s) => s !== mine && countsForBest(s)).map((s) => s.totalActiveMs);
  if (others.length === 0) return `Your first full run: ${formatElapsed(mine.totalActiveMs)}.`;
  const lead = Math.min(...others) - mine.totalActiveMs;
  if (lead === 0) return 'As fast as your best.';
  return lead > 0 ? `Your fastest run, ${formatElapsed(lead)} ahead of the next.` : `${formatElapsed(-lead)} behind your best.`;
}
