# Bank format

What the app reads, and what it rejects. The code is the authority: `server/problems/bank.ts` (loader and shape checks), `server/problems/validate.ts` (simulation checks), `shared/types.ts` (field types), `shared/blocks.ts` (block ids). If this file and the code disagree, follow the code and fix this file.

## Files of one problem

```text
problems/<id>/
  meta.yaml        id, title, difficulty, block, mark, tags, suggestedMinutes, topModule, companies?
  problem.md       the statement the user sees
  rubric.yaml      whiteboard points (with hints) and code review points
  tb/tb.sv         hidden testbench; its top module is named tb
  ref/<topModule>.sv        reference solution, never shown
  mutants/m<N>_<mistake>.sv broken versions the testbench must catch
  followups/
    01-<slug>/     a discussion follow-up
      meta.yaml    type: discussion, title
      prompt.md    the question
      rubric.yaml  points: the reference answer
    02-<slug>/     a code follow-up
      meta.yaml    type: code, title, topModule
      prompt.md    the task, with the interface
      tb/tb.sv  ref/<topModule>.sv  mutants/m<N>_<mistake>.sv
```

The folder name is the id. Simplest complete example: `problems/seq-detector/`.

## meta.yaml

```yaml
id: clock-switch
title: Glitch-Free Clock Switch
difficulty: medium
block: clock
mark: CKSW
tags: [clocking]
suggestedMinutes: 30
topModule: clk_switch
```

| Field | Rule | Enforced |
|---|---|---|
| `id` | Lowercase words joined by hyphens, same as the folder name | by `check-bank.ts` |
| `title` | Title Case, as the user sees it in the problem list. A follow-up's title is in sentence case ("Unserved requesters first") | no |
| `difficulty` | `easy`, `medium` or `hard` | by `check-bank.ts` |
| `block` | One of `io`, `clock`, `flow`, `arb`, `mem`, `logic` (table below) | app start |
| `mark` | 1 to 6 characters, no spaces, not used by any other problem. The bank uses capitals and digits | app start |
| `tags` | A short list. Reuse tags already in use (`check-bank.ts --list` prints them) before inventing one | no |
| `suggestedMinutes` | The time budget. The session is marked overtime when its active time, all phases and follow-ups together, exceeds it. Set it from problems of the same difficulty and size (`check-bank.ts --list`) | no |
| `topModule` | The module the user must write, snake_case. The lint step uses it as the top. A code follow-up has its own, usually the main name with a suffix (`rr_arbiter_fair`, `sync_fifo_fwft`) | app start |
| `companies` | Optional list of `{ name, source, note? }`. **Only from the user, never guessed.** `source` says where the attribution comes from, for example `my onsite, 2026-03` | app start |

Blocks (`shared/blocks.ts`):

| `block` | Label | Kinds of problem |
|---|---|---|
| `io` | I/O & serial | UART-like receivers, SPI, I2S, JTAG, debounce |
| `clock` | Clocking & CDC | clock divider, clock switch, async FIFO, CDC handshake |
| `flow` | Flow control | sync FIFO, skid buffer, credit flow, AXI-Lite, ID reorder |
| `arb` | Arbitration | round-robin, stream arbiter, age tracker, FR-FCFS picker |
| `mem` | Memory & cache | LRU, set-associative cache, ECC, write buffer, DRAM bank, refresh |
| `logic` | Datapath & FSM | sequence detector, LFSR, mod-5, multiplier, mux logic |

Difficulty and time, from the bank as it stands: easy 15 to 30 minutes, medium 25 to 35, hard 40 to 45.

## problem.md

Shape, in this order:

1. `# Title`
2. One short paragraph on what to build, ending with "with this exact interface:". A problem from an unfamiliar domain may open with a few sentences of background first (see `problems/dram-bank/problem.md`).
3. The interface as one `systemverilog` fenced block: the module header with parameters and ports, nothing else.
4. `## Behavior`, a bullet list of rules.

Reset wording used across the bank: "`rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles." followed by the state after reset.

Interface conventions:

- `logic` ports, `parameter int`, widths derived from parameters (`$clog2(DEPTH)`).
- An array port is unpacked, as in `output logic [WIDTH-1:0] age [0:DEPTH-1]` (`problems/age-tracker/`); Verilator 5 accepts it.
- An input that configures the module and does not change in use (a pattern, a weight) is worded like "`pattern` only changes while `rst_n` is low". A design may load it during reset or read it live, so the tb sets it on a falling edge while reset is low and holds it through at least two rising edges before releasing reset.

### Markdown subset

The app renders statements and prompts with its own small renderer (`web/src/lib/markdown.tsx`). It knows headings, paragraphs, fenced code blocks, `-` and `1.` lists nested by indentation, `inline code` and `**bold**`. Everything else is shown as raw characters:

- no tables: draw them as aligned text in a fenced block;
- no code block inside a list item: end the list, put the block at the left margin, start a new list after it;
- no `*italic*`, links, images, block quotes or HTML.

`check-bank.ts` reports these.

## rubric.yaml

```yaml
whiteboard:
  - id: overlap
    level: must
    point: Overlapping matches are detected, so bits at the end of one match can begin the next one
    hints:
      - Feed 1 0 1 1 0 1 1. How many times should detected go high?
      - Right after a match, which of the bits already seen could still be the start of the next match?
code_review:
  - id: registered-output
    point: detected comes straight from a flip-flop or from state only, so it cannot glitch with din
```

| Part | Rule | Enforced |
|---|---|---|
| whiteboard `id` | Unique in the problem | app start |
| whiteboard `level` | `must` or `plus`; at least one `must` | app start |
| whiteboard `hints` | Exactly two | app start |
| counts | 3 or 4 `must`, 1 to 3 `plus`, 4 or 5 `code_review` | convention |

How the app uses them:

- **Whiteboard gate.** The AI, or the user in a self-check, sorts every point into satisfied or missing. The user passes when no `must` point is missing. `plus` points change the score only.
- **Hints.** The AI writes no hints. After an AI grade, round 1 shows `hints[0]` of each missing point, round 2 shows `hints[1]`, and after round 3 the `point` text itself is shown and the session moves on. So the `point` is the answer and the hints must not be.
- **Without an AI (self-check).** The hints of every `must` point, missing or not, are shown as questions before the user has seen the points. Then every `point` is shown and the user ticks what their own work covers, for the whiteboard, the code review and a discussion. So a hint must make sense to a user who did not miss the point, and a point must be something a user can judge in their own work.
- **Code review.** Runs once, on the user's passing RTL of the main problem, against `code_review`. Code follow-ups get no AI review.

A YAML value that contains `: ` must be quoted, or the file does not load.

## Follow-ups

- **Order** is the folder name, sorted. A session records follow-ups by position, so a new follow-up takes the next free number. Inserting one in the middle shifts every older record of that problem.
- **Discussion**: `meta.yaml` has `type: discussion` and `title`. `rubric.yaml` has `points:` (each `id` and `point`), at least one, the bank keeps 3 to 5. The AI scores the user's written answer 1 to 5 against the points. Without an AI, the score comes from the share of the points the user ticks.
- **Code**: `meta.yaml` has `type: code`, `title` and its own `topModule`. It needs `tb/` and `ref/` (app start) and mutants (validation). It has no `rubric.yaml`: the file is never read.
- **Starter code** of a code follow-up is the user's last passing file from the nearest earlier code follow-up, or else from the main problem. If the follow-up should start from the main design but comes after another code follow-up, say so in the first sentence of the prompt.

## How a submission is built and judged

```text
verilator --binary --timing --trace -Wno-fatal --top-module tb -Mdir obj <tb files> <the user's one file>
verilator --lint-only -Wall -Wno-DECLFILENAME --top-module <topModule> <the user's one file>
```

- The user submits **one file**. A helper module, given or reused from the main problem, lives in that same file, so the ref and every mutant contain it too, and the tb never defines a module the user writes.
- The testbench prints one line per test and `DONE` at the end:

  ```text
  TEST <name> PASS
  TEST <name> FAIL cycle=<n> expected=<v> got=<v>
  DONE
  ```

  `<name>`, `<v>` contain no spaces. A run without `DONE`, or with no test line, is a failure.
- Limits from `config/settings.json`: the build may take 120 s and the run 10 s (`simRunTimeoutMs`). A run that hangs is reported as a timeout with no test names.
- `wave.vcd` in the run folder is copied out and shown to the user, so the tb keeps `$dumpfile("wave.vcd"); $dumpvars;`.
- Lint warnings of the user's file are shown to them. They do not fail the run.

## What rejects a problem

| When | What |
|---|---|
| App start and `npm run validate-bank` | A folder with `meta.yaml` but an unreadable or missing `rubric.yaml`, `problem.md` or follow-up file (the loader throws); no `topModule`; bad `block` or `mark`; a repeated `mark`; bad `companies`; a repeated whiteboard id; a point without exactly two hints; no `must` point; a code follow-up without `tb/` or `ref/`; a discussion follow-up without points |
| `npm run validate-bank` | The ref does not pass every test; a mutant passes, does not compile or times out; `mutants/` is empty |
| `tests/server/bank.test.ts` | The number of problems in the real bank differs from the number written in the test |

Other tests may spell out the bank's problem ids without failing when one is missing (`tests/web/floorplan.test.ts` lists them per block). `check-bank.ts` warns about those.

A half-written problem folder therefore stops the app from starting. Do not leave one behind, and do not restart the server while another author is still writing.

The app reads the bank once, at server start. A new or changed problem shows up after a restart. A session that is open on a problem whose follow-up list changed breaks when it reaches the changed position.
