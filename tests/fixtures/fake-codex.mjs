#!/usr/bin/env node
// Stand-in for the codex CLI in tests.
// `debug models`: prints FAKE_MODELS (JSON) or a small default catalog; FAKE_MODELS=fail exits 1.
// `exec`: FAKE_MODE ok | garbage | exit | sleep | badschema | nooutput. ok/badschema write FAKE_DATA to the -o file.
// Writes what it was called with to FAKE_ARGV_OUT as JSON: { argv, cwd, hasOpenaiKey, hasCodexKey, schema, cwdFiles }.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const after = (flag) => argv[argv.indexOf(flag) + 1];

if (argv[0] === 'debug' && argv[1] === 'models') {
  if (process.env.FAKE_MODELS === 'fail') {
    process.stderr.write('fake failure');
    process.exit(1);
  }
  const fallback = {
    models: [
      { slug: 'gpt-test-luna', display_name: 'GPT-Test-Luna', visibility: 'list' },
      { slug: 'gpt-test-hidden', display_name: 'GPT-Test-Hidden', visibility: 'hide' },
      { slug: 'gpt-test-terra', display_name: 'GPT-Test-Terra', visibility: 'list' },
    ],
  };
  process.stdout.write(process.env.FAKE_MODELS ?? JSON.stringify(fallback));
  process.exit(0);
}

if (process.env.FAKE_ARGV_OUT) {
  const schemaPath = argv.includes('--output-schema') ? after('--output-schema') : undefined;
  writeFileSync(
    process.env.FAKE_ARGV_OUT,
    JSON.stringify({
      argv,
      cwd: process.cwd(),
      hasOpenaiKey: 'OPENAI_API_KEY' in process.env,
      hasCodexKey: 'CODEX_API_KEY' in process.env,
      schema: schemaPath && existsSync(schemaPath) ? JSON.parse(readFileSync(schemaPath, 'utf8')) : undefined,
      cwdFiles: readdirSync(process.cwd()),
    }),
  );
}

const out = argv.includes('-o') ? after('-o') : undefined;
const apiError = JSON.stringify({ type: 'error', status: 400, error: { type: 'invalid_request_error', message: 'FAKE-EXIT-MESSAGE' } });

switch (process.env.FAKE_MODE) {
  case 'ok':
  case 'badschema':
    writeFileSync(out, process.env.FAKE_DATA ?? '{}');
    break;
  case 'garbage':
    writeFileSync(out, 'this is not json');
    break;
  case 'nooutput':
    break;
  case 'exit':
    process.stderr.write(`Reading additional input from stdin...\nERROR: ${apiError}\n`);
    process.exit(1);
    break;
  case 'sleep':
    setTimeout(() => {}, 60_000);
    break;
  default:
    process.stderr.write(`unknown FAKE_MODE ${process.env.FAKE_MODE}`);
    process.exit(2);
}
