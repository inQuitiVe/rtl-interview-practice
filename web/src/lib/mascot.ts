import type { SessionView, SimResult } from '../../../shared/types.ts';
import { MAX_ROUNDS } from '../components/HintPanel.tsx';
import { failedRunText } from './failedRun.ts';

export type Pose = 'standing' | 'thinking' | 'asleep' | 'pleased';

export interface MascotInput {
  view: SessionView;
  /** An AI call of this page is running. */
  waiting: boolean;
  /** The last testbench run of this phase. */
  lastSim: SimResult | null;
  /** The user came back from time the server did not count, and has not acted since. */
  returned: boolean;
  totalMs: number;
  /** A finished review or follow-up is still on screen; the next phase has not opened yet. */
  between?: boolean;
}

/** What to do in this phase, in one line. */
export function phaseInstruction(view: SessionView): string {
  const { phase, rtl } = view.state;
  const { meta, followupCount } = view.problem;
  switch (phase) {
    case 'whiteboard':
      return `Plan before you write RTL: draw the block diagram, list the ports, and argue the tradeoffs. ${
        view.selfGraded
          ? 'You then check the plan yourself, questions first and the key points after'
          : 'A strict reviewer checks the plan for the key points of this problem'
      }; up to ${MAX_ROUNDS} rounds.`;
    case 'rtl':
      return `Implement ${meta.topModule}. A hidden testbench checks it. Run it as often as you need; the number of runs counts toward the score.`;
    case 'review':
      return `Your RTL passed the testbench after ${rtl.attempts} run${rtl.attempts === 1 ? '' : 's'}. Next, ${
        view.selfGraded ? 'check it yourself' : 'an AI reviewer reads it'
      } for structure, coding style, and hardware intent.`;
    default:
      return view.currentFollowup ? `Follow-up ${view.currentFollowup.index + 1} of ${followupCount}: ${view.currentFollowup.title}` : '';
  }
}

/** What the sea lion says and how it looks. It has no words of its own beyond this fixed set. */
export function mascotLine({ view, waiting, lastSim, returned, totalMs, between = false }: MascotInput): { pose: Pose; lines: string[] } {
  if (waiting) return { pose: 'thinking', lines: ['Reading it now. The clock is paused.'] };
  if (returned) return { pose: 'asleep', lines: ['Welcome back. The time away was not counted.'] };

  if (view.check) {
    const ask = view.check.step === 'questions' ? 'Can your plan answer these?' : 'Tick only what your work really covers.';
    return { pose: 'standing', lines: [`${ask} The clock is paused.`] };
  }

  const { phase, whiteboard } = view.state;
  if (phase === 'whiteboard' && whiteboard.visibleHints.length > 0) {
    return { pose: 'standing', lines: whiteboard.visibleHints.map((h) => h.text) };
  }
  if (lastSim?.status === 'fail') {
    const failed = lastSim.tests.filter((t) => !t.passed);
    const [first] = failed;
    const mismatch = first ? ` First mismatch: ${first.name}${first.cycle === undefined ? '' : ` at cycle ${first.cycle}`}.` : '';
    return { pose: 'standing', lines: [`${failedRunText(failed.length, lastSim.tests.length)}.${mismatch}`] };
  }
  if (lastSim?.status === 'pass') return { pose: 'pleased', lines: [`All ${lastSim.tests.length} passed.`] };

  const { suggestedMinutes } = view.problem.meta;
  if (totalMs > suggestedMinutes * 60_000) {
    return { pose: 'standing', lines: [`Past the suggested ${suggestedMinutes} minutes. It is only flagged; keep going.`] };
  }
  const instruction = between ? '' : phaseInstruction(view);
  return { pose: 'standing', lines: instruction ? [instruction] : [] };
}
