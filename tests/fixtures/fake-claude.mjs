#!/usr/bin/env node
// Stand-in for the claude CLI in tests. Modes (FAKE_MODE): ok | garbage | exit | sleep | badschema.
// Writes what it was called with to FAKE_ARGV_OUT as JSON: { argv, cwd, hasApiKey, hasAuthToken }.
import { writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
if (process.env.FAKE_ARGV_OUT) {
  writeFileSync(
    process.env.FAKE_ARGV_OUT,
    JSON.stringify({
      argv,
      cwd: process.cwd(),
      hasApiKey: 'ANTHROPIC_API_KEY' in process.env,
      hasAuthToken: 'ANTHROPIC_AUTH_TOKEN' in process.env,
    }),
  );
}

const envelope = (fields) =>
  JSON.stringify({ type: 'result', subtype: 'success', is_error: false, duration_ms: 5, num_turns: 1, result: '', session_id: 'fake', usage: { input_tokens: 1, output_tokens: 1 }, ...fields });

switch (process.env.FAKE_MODE) {
  case 'ok':
  case 'badschema':
    process.stdout.write(envelope({ structured_output: JSON.parse(process.env.FAKE_DATA ?? '{}') }));
    break;
  case 'garbage':
    process.stdout.write('this is not json');
    break;
  case 'exit':
    process.stdout.write(envelope({ subtype: 'error', is_error: true, api_error_status: 404, result: 'FAKE-EXIT-MESSAGE' }));
    process.exit(1);
    break;
  case 'sleep':
    setTimeout(() => {}, 60_000);
    break;
  default:
    process.stderr.write(`unknown FAKE_MODE ${process.env.FAKE_MODE}`);
    process.exit(2);
}
