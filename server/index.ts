import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { HOST, buildApp } from './app.ts';
import { loadSettings } from './config.ts';
import { createClaudeJudge } from './judge/judges.ts';
import { loadBank } from './problems/bank.ts';
import { createEngine } from './sessions/engine.ts';
import { runLint, runSimulation } from './sim/verilator.ts';

const settings = loadSettings();
const problems = loadBank(settings.problemsDir);
const engine = createEngine({
  settings,
  problems,
  judge: createClaudeJudge(settings),
  simulate: runSimulation,
  lint: runLint,
  now: () => Date.now(),
});

const dist = resolve('web/dist');
const app = buildApp(engine, { staticDir: existsSync(dist) ? dist : undefined });
await app.listen({ host: HOST, port: settings.port });
console.log(`RTL practice: http://${HOST}:${settings.port} (${problems.length} problems)`);
