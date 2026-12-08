import { mkdtempSync, writeFileSync } from 'node:fs';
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
});
