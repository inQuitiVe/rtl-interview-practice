import { readFileSync } from 'node:fs';
import type { Settings } from '../shared/types.ts';

const DEFAULTS: Settings = {
  claudeCommand: 'claude',
  model: null,
  claudeTimeoutMs: 180_000,
  simBuildTimeoutMs: 120_000,
  simRunTimeoutMs: 10_000,
  port: 5174,
  problemsDir: 'problems',
  sessionsDir: 'sessions',
  logsDir: 'logs',
  codexCommand: 'codex',
  graderFile: 'config/grader.local.json',
  notesDir: 'notes',
};

export function loadSettings(path = 'config/settings.json'): Settings {
  const raw = JSON.parse(readFileSync(path, 'utf8')) as Partial<Settings>;
  return { ...DEFAULTS, ...raw };
}
