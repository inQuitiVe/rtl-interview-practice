import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadSettings } from '../../server/config.ts';
import type { Judge } from '../../server/judge/judges.ts';
import { regrade } from '../../server/judge/regrade.ts';

const s = { ...loadSettings(), problemsDir: 'tests/fixtures/problems' };
let dir: string;
let judge: { whiteboard: ReturnType<typeof vi.fn>; codeReview: ReturnType<typeof vi.fn>; discussion: ReturnType<typeof vi.fn> };
const state = { id: 'x', problemId: 'mini', rtl: { attempts: 2, passed: true, lastPassingFile: 'rtl-attempt-2.sv', lintWarnings: ['%Warning-X: y'] } };

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'regrade-'));
  writeFileSync(join(dir, 'state.json'), JSON.stringify(state));
  judge = { whiteboard: vi.fn(async () => ({ missing: [], satisfied: [], observations: '' })), codeReview: vi.fn(async () => ({ score: 3, comments: '', met: [], unmet: [] })), discussion: vi.fn(async () => ({ score: 2, feedback: '', met: [], unmet: [] })) };
});

describe('regrade', () => {
  it('whiteboard uses the latest round', async () => {
    for (const n of [1, 2]) {
      writeFileSync(join(dir, `whiteboard-r${n}.fields.json`), JSON.stringify({ ports: `P${n}`, tradeoffs: `T${n}` }));
      writeFileSync(join(dir, `whiteboard-r${n}.excalidraw`), JSON.stringify({ elements: [{ id: 't', type: 'text', text: `NOTE${n}` }] }));
      copyFileSync('tests/fixtures/halves.png', join(dir, `whiteboard-r${n}.png`));
    }
    await regrade(dir, 'whiteboard', s, judge as unknown as Judge);
    expect(judge.whiteboard).toHaveBeenCalledWith(expect.objectContaining({ round: 2, ports: 'P2', tradeoffs: 'T2', pngPath: join(dir, 'whiteboard-r2.png'), sceneText: expect.stringContaining('NOTE2') }));
  });

  it('review uses the passing RTL and the stored lint warnings', async () => {
    writeFileSync(join(dir, 'rtl-attempt-1.sv'), 'FIRST');
    writeFileSync(join(dir, 'rtl-attempt-2.sv'), 'PASSING');
    await regrade(dir, 'review', s, judge as unknown as Judge);
    expect(judge.codeReview).toHaveBeenCalledWith(expect.objectContaining({ rtlCode: 'PASSING', lintWarnings: ['%Warning-X: y'] }));
  });

  it('followup-2 reads the saved answer for the second follow-up', async () => {
    mkdirSync(join(dir, 'followup-02'));
    writeFileSync(join(dir, 'followup-02', 'answer.md'), 'SAVED-ANSWER');
    await regrade(dir, 'followup-2', s, judge as unknown as Judge);
    expect(judge.discussion).toHaveBeenCalledWith(expect.objectContaining({ followupIndex: 1, answer: 'SAVED-ANSWER' }));
  });

  it('never writes state.json and rejects bad stages', async () => {
    const before = readFileSync(join(dir, 'state.json'), 'utf8');
    await expect(regrade(dir, 'followup-1', s, judge as unknown as Judge)).rejects.toThrow(/not a discussion/);
    await expect(regrade(dir, 'bogus', s, judge as unknown as Judge)).rejects.toThrow(/stage/);
    await expect(regrade(dir, 'whiteboard', s, judge as unknown as Judge)).rejects.toThrow(/whiteboard/);
    expect(readFileSync(join(dir, 'state.json'), 'utf8')).toBe(before);
  });
});
