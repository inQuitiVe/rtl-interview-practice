import type { PhaseKey, SessionView } from '../../../shared/types.ts';
import { phaseLabel } from '../components/PhaseTimer.tsx';

export type PhaseColour = 'arch' | 'rtl' | 'signoff' | 'eco';

export interface PhaseSegment {
  key: PhaseKey;
  /** What the bar prints: ARCH, RTL, SIGN-OFF, ECO 1… */
  short: string;
  /** The plain name, for the accessible name. */
  name: string;
  colour: PhaseColour;
  /** Skipped: before the current phase, and no time was ever spent in it (the review after a given-up RTL). */
  state: 'done' | 'current' | 'todo' | 'skipped';
  /** Only for a phase that is done. */
  activeMs?: number;
}

/** The phases of this session in order: whiteboard, RTL, review, then its follow-ups. */
export function phaseSegments(view: SessionView): PhaseSegment[] {
  const phases: [PhaseKey, string, PhaseColour][] = [
    ['whiteboard', 'ARCH', 'arch'],
    ['rtl', 'RTL', 'rtl'],
    ['review', 'SIGN-OFF', 'signoff'],
    ...view.state.followups.map((_, i): [PhaseKey, string, PhaseColour] => [`followup-${i}`, `ECO ${i + 1}`, 'eco']),
  ];
  const found = phases.findIndex(([key]) => key === view.state.phase);
  const current = found === -1 ? phases.length : found; // 'done' comes after every phase
  return phases.map(([key, short, colour], i) => {
    const segment = { key, short, name: phaseLabel(key), colour };
    if (i === current) return { ...segment, state: 'current' };
    if (i > current) return { ...segment, state: 'todo' };
    const time = view.times.byPhase[key];
    return time ? { ...segment, state: 'done', activeMs: time.activeMs } : { ...segment, state: 'skipped' };
  });
}
