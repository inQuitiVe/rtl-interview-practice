import type { SessionView } from '../../shared/types.ts';
import { phaseSegments } from '../../web/src/lib/phases.ts';

const time = (activeMs: number) => ({ activeMs, aiWaitMs: 0 });
const view = (phase: string, byPhase: object, followups = 2): SessionView =>
  ({
    state: { phase, followups: Array.from({ length: followups }, (_, i) => ({ id: `0${i + 1}-f` })) },
    times: { byPhase, totalActiveMs: 0, overtime: false, pausedForAi: false, computedAt: 0 },
  }) as unknown as SessionView;

it('one segment per phase, in order', () => {
  const s = phaseSegments(view('rtl', { whiteboard: time(776_000), rtl: time(5_000) }));
  expect(s.map((x) => x.key)).toEqual(['whiteboard', 'rtl', 'review', 'followup-0', 'followup-1']);
  expect(s.map((x) => x.short)).toEqual(['ARCH', 'RTL', 'SIGN-OFF', 'ECO 1', 'ECO 2']);
  expect(s.map((x) => x.name)).toEqual(['Whiteboard', 'RTL', 'Code review', 'Follow-up 1', 'Follow-up 2']);
  expect(s.map((x) => x.colour)).toEqual(['arch', 'rtl', 'signoff', 'eco', 'eco']);
  expect(s.map((x) => x.state)).toEqual(['done', 'current', 'todo', 'todo', 'todo']);
  expect(s.map((x) => x.activeMs)).toEqual([776_000, undefined, undefined, undefined, undefined]);
});

it('a given-up RTL leaves the review skipped', () => {
  const s = phaseSegments(view('followup-0', { whiteboard: time(1), rtl: time(2), 'followup-0': time(3) }));
  expect(s.map((x) => x.state)).toEqual(['done', 'done', 'skipped', 'current', 'todo']);
});

it('a finished session has no current segment', () => {
  const s = phaseSegments(view('done', { whiteboard: time(1), rtl: time(2), 'followup-0': time(3) }, 1));
  expect(s.map((x) => x.state)).toEqual(['done', 'done', 'skipped', 'done']);
});
