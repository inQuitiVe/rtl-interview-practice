# Toolchain findings (Task 1, 2026-12-07)

Verified on this machine: macOS arm64, Node v26.0.0, Verilator 5.054, Claude Code CLI 2.1.175.
Every number below is a single observation from the CLI's own `usage` field, not a benchmark.

## Verilator command

```
verilator --binary --timing --trace -Wno-fatal --top-module tb -Mdir obj <tb files> <rtl files>
./obj/Vtb        # run with cwd = the build dir
```

- **Paths must not contain spaces.** GNU Make refuses to build in a directory whose path has a space:
  `verilated.mk:76: *** Unsupported: GNU Make cannot build in directories containing spaces`.
  This project currently lives under `~/Library/Application Support/...`. The runner therefore copies the testbench and RTL files into a fresh `mkdtemp` directory under `os.tmpdir()` (no spaces) and builds there.
- Build of a tiny design took about 4 s (`/usr/bin/time -p`, user 3.47 s).
- After `$finish`, the binary prints extra report lines starting with `- ` (e.g. `- Verilator: $finish at 66ps`). The parser ignores every line that isn't `TEST …` or `DONE`.
- Testbench rule: **drive inputs on `@(negedge clk)`**, never in the same delta as `@(posedge clk)`. Releasing reset right after `@(posedge clk)` raced and gave count 6 instead of 5.

Lint: `verilator --lint-only -Wall --top-module <top> <files>`. A clean file exits 0 and prints only `- V e r i l a t i o n` report lines. Warnings exit 1 and look like:
```
%Warning-WIDTHTRUNC: w.sv:2:12: Operator ASSIGNW expects 4 bits on the Assign RHS, ...
```
Take the lines that start with `%Warning-`.

## VCD

Works. With `--trace` and `$dumpfile("wave.vcd"); $dumpvars;` in the testbench, `wave.vcd` is written to the run directory.

## Claude envelope

`claude -p ... --output-format json` prints one JSON object on stdout. Top-level keys:
`type, subtype, is_error, api_error_status, duration_ms, duration_api_ms, ttft_ms, ttft_stream_ms, time_to_request_ms, num_turns, result, stop_reason, session_id, total_cost_usd, usage, modelUsage, permission_denials, structured_output, terminal_reason, fast_mode_state, uuid`.

- Token counts: `usage.input_tokens`, `usage.cache_creation_input_tokens`, `usage.cache_read_input_tokens`, `usage.output_tokens`.
- The model used is the key of `modelUsage`. The default here is `claude-sonnet-4-6`.
- Auth: `claude auth status` reports `authMethod: "claude.ai"`, `subscriptionType: "pro"`. `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` are unset. Calls use the Pro subscription.

## Structured output path

`structured_output` (top-level). With `--json-schema`, `result` is an empty string and `structured_output` holds the object, e.g. `{"answer": "OK"}`.

## Error shape

An invalid model (`--model nonexistent-model-xyz`) gives **exit code 1**. stdout is still a JSON envelope with `is_error: true`, `api_error_status: 404`, and the message in `result`. stderr was empty.
→ On exit ≠ 0: kind `exit`; message = `result` from the stdout JSON if it parses, else stderr.

## Image method

Method (a) works: give the absolute path in the prompt and enable the Read tool.
```
--tools Read --allowedTools Read
prompt: Read the image file at this exact path: "<absolute path>". ...
```
The answer correctly named red (left) and blue (right). Quoted paths containing spaces also worked. Method (b) was not needed.

## Base args

```
-p <prompt> --output-format json --json-schema <schema> \
--no-session-persistence --strict-mcp-config --setting-sources project \
--system-prompt <system prompt> --tools ""        # or: --tools Read --allowedTools Read
```

- **Run with `cwd` = a fresh temp directory** (`mkdtemp` under `os.tmpdir()`), not the session directory. With the same flags, an image call cost about 36k input tokens with `cwd` inside this project and about 5k from a temp dir. Copy the PNG into the temp dir and give that path.
- Never use `--bare`: it ignores the claude.ai login.

## Token counts

Prompt "Reply with the word OK." with a 1-field schema, `cwd` = temp dir. Total input = input + cache_creation + cache_read.

| Variant | Total input tokens |
|---|---|
| (i) `--tools "" --strict-mcp-config --no-session-persistence` | 34,003 |
| (ii) (i) + `--system-prompt "You are a grader."` | 21,920 |
| (iii) (ii) + `--setting-sources project` | 1,544 |
| Image (Read tool) with (iii) flags, `cwd` = temp dir | 4,969 |
| Image (Read tool) with (iii) flags, `cwd` = inside this project | 36,212 |

Chosen: variant (iii), plus a temp-dir `cwd`.
