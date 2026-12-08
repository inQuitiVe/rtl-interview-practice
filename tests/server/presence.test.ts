import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clockEnd, loadPresence, markSeen } from '../../server/sessions/presence.ts';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'presence-'));
});

describe('presence', () => {
  it('records a gap of more than 2 minutes as away; exactly 2 minutes is not', () => {
    expect(markSeen(dir, 1_000)).toEqual({ away: false }); // first sign of life: nothing to compare with
    expect(markSeen(dir, 121_000)).toEqual({ away: false });
    expect(markSeen(dir, 241_001)).toEqual({ away: true });
    expect(loadPresence(dir)).toEqual({ lastSeenAt: 241_001, away: [{ from: 121_000, to: 241_001 }] });
  });

  it('a folder without a readable presence.json is not tracked yet', () => {
    expect(loadPresence(dir)).toEqual({ away: [] });
    writeFileSync(join(dir, 'presence.json'), '{');
    expect(loadPresence(dir)).toEqual({ away: [] });
    expect(markSeen(dir, 5_000)).toEqual({ away: false });
    expect(loadPresence(dir)).toEqual({ lastSeenAt: 5_000, away: [] });
  });

  it('clockEnd stops at the last sign of life once it is more than 2 minutes old', () => {
    expect(clockEnd({ lastSeenAt: 1_000, away: [] }, 121_000)).toBe(121_000);
    expect(clockEnd({ lastSeenAt: 1_000, away: [] }, 121_001)).toBe(1_000);
    expect(clockEnd({ away: [] }, 5_000)).toBe(5_000);
  });

  it('without a sign of life on record, the last saved action stands in for it', () => {
    expect(markSeen(dir, 170_000, () => 50_000)).toEqual({ away: false }); // exactly 2 minutes: not away
    rmSync(join(dir, 'presence.json'));
    expect(markSeen(dir, 200_000, () => 50_000)).toEqual({ away: true });
    expect(loadPresence(dir)).toEqual({ lastSeenAt: 200_000, away: [{ from: 50_000, to: 200_000 }] });
    expect(markSeen(dir, 400_000, () => 0)).toEqual({ away: true }); // once on record, the sign of life wins
    expect(loadPresence(dir).away.at(-1)).toEqual({ from: 200_000, to: 400_000 });
  });

  it('clockEnd falls back to the last saved action when there is no sign of life on record', () => {
    expect(clockEnd({ away: [] }, 200_000, 50_000)).toBe(50_000);
    expect(clockEnd({ away: [] }, 170_000, 50_000)).toBe(170_000);
    expect(clockEnd({ lastSeenAt: 150_000, away: [] }, 400_000, 50_000)).toBe(150_000);
  });
});
