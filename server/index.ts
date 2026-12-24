import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { HOST, buildApp } from './app.ts';
import { loadSettings } from './config.ts';
import { createGraderStore } from './judge/grader.ts';
import { createJudge } from './judge/judges.ts';
import { createNotesStore } from './notes/store.ts';
import { createVersioner } from './notes/versions.ts';
import { loadValidBank } from './problems/bank.ts';
import { createEngine } from './sessions/engine.ts';
import { lintSource, runLint, runSimulation } from './sim/verilator.ts';

const settings = loadSettings();
const grader = createGraderStore(settings);
let problems;
try {
  problems = loadValidBank(settings.problemsDir);
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
const engine = createEngine({
  settings,
  problems,
  judge: createJudge(settings, () => grader.current()),
  selfGraded: () => grader.current().provider === 'self',
  simulate: runSimulation,
  lint: runLint,
  now: () => Date.now(),
});

const now = () => Date.now();
const notesStore = createNotesStore({ dir: settings.notesDir, now });
const notes = {
  store: notesStore,
  versioner: createVersioner({ repoRoot: process.cwd(), notesDir: settings.notesDir, store: notesStore, now }),
  lint: lintSource,
};

const dist = resolve('web/dist');
const app = buildApp(engine, { staticDir: existsSync(dist) ? dist : undefined, grader, notes });
await app.listen({ host: HOST, port: settings.port });
console.log(`RTL practice: http://${HOST}:${settings.port} (${problems.length} problems)`);
