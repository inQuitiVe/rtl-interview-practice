import type { TestCaseResult } from '../../shared/types.ts';

const PASS_RE = /^TEST (\S+) PASS\s*$/;
const FAIL_RE = /^TEST (\S+) FAIL(?: cycle=(\d+))?(?: expected=(\S+))?(?: got=(\S+))?\s*$/;
// Any other FAIL line is still a failure; its details are kept as they are.
const LOOSE_FAIL_RE = /^TEST (\S+) FAIL\s+(.*)$/;

export function parseTbOutput(stdout: string): { tests: TestCaseResult[]; done: boolean } {
  const tests: TestCaseResult[] = [];
  let done = false;
  for (const raw of stdout.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === 'DONE') {
      done = true;
      continue;
    }
    const pass = PASS_RE.exec(line);
    if (pass) {
      tests.push({ name: pass[1], passed: true });
      continue;
    }
    const fail = FAIL_RE.exec(line);
    if (fail) {
      const t: TestCaseResult = { name: fail[1], passed: false };
      if (fail[2] !== undefined) t.cycle = Number(fail[2]);
      if (fail[3] !== undefined) t.expected = fail[3];
      if (fail[4] !== undefined) t.got = fail[4];
      tests.push(t);
      continue;
    }
    const loose = LOOSE_FAIL_RE.exec(line);
    if (loose) tests.push({ name: loose[1], passed: false, expected: loose[2] });
  }
  return { tests, done };
}
