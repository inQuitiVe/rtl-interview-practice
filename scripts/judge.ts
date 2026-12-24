// Usage: npm run judge -- <session-dir> <whiteboard|review|followup-<n>>
// Re-grades one stage from the files saved in the session folder, prints the JSON result,
// and writes the result file. It never changes state.json.
import { resolve } from 'node:path';
import { loadSettings } from '../server/config.ts';
import { createGraderStore } from '../server/judge/grader.ts';
import { createJudge } from '../server/judge/judges.ts';
import { regrade } from '../server/judge/regrade.ts';

const [sessionDir, stage] = process.argv.slice(2);
if (!sessionDir || !stage) {
  console.error('Usage: npm run judge -- <session-dir> <whiteboard|review|followup-<n>>');
  process.exit(2);
}
const settings = loadSettings();
// Re-grades with the grader chosen in the top bar. With No AI (the default) it only says that no AI grader is chosen.
const grader = createGraderStore(settings);
try {
  const result = await regrade(resolve(sessionDir), stage, settings, createJudge(settings, () => grader.current()));
  console.log(JSON.stringify(result, null, 2));
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
