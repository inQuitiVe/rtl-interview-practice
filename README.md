# RTL Interview Practice

[![CI](https://github.com/inQuitiVe/rtl-interview-practice/actions/workflows/ci.yml/badge.svg)](https://github.com/inQuitiVe/rtl-interview-practice/actions/workflows/ci.yml)

![A practice session: plan the sequence detector on the whiteboard, write the RTL, fail a hidden testbench, fix it, and review the code](docs/practice-session.webp)

*One session of the sequence detector, from the whiteboard to the sign-off review.*

**Why it is needed.** An RTL interview asks for a plan first, then for code, and then changes the requirement. Coding sites check only the code, and mostly software. A wrong pulse in the 24th clock cycle needs a simulator to find it.

**What it does.** The app runs on your own computer and takes you through a whole interview: plan on a whiteboard, write SystemVerilog, pass a testbench you cannot see, review the code, and answer follow-ups that change the design. It has **29 problems and 53 follow-ups**, from a round-robin arbiter to a write-back cache. An AI can grade the plan and the review, and without one you check yourself against the same points.

**Why the verdict can be trusted.** Each testbench has to pass a correct design and catch every bug that was planted in a copy of it. The bank holds 221 such broken designs, and CI simulates all of them.

## At a glance

| Property | Value |
|---|---|
| Problems | 29: 10 easy, 11 medium, 8 hard |
| Follow-ups | 53: 21 change the code, 32 are discussed |
| Planted bugs | 221 broken designs, each caught by its testbench |
| Plan check | 100 points that a plan must cover, two rounds of hints |
| Simulator | Verilator 5, with a waveform file for every run |
| Graders | None (self-check), Claude Code or Codex |
| Server | TypeScript, Fastify, only reachable from your own computer |
| Web | React, Excalidraw whiteboard, Monaco editor |

```mermaid
flowchart LR
    subgraph session [One session]
        direction LR
        arch["ARCH<br/>whiteboard plan"] --> gate{"must points<br/>covered?"}
        gate -->|"no: hints"| arch
        gate -->|yes| rtl["RTL<br/>SystemVerilog"]
        rtl --> sim{"hidden<br/>testbench"}
        sim -->|"first mismatch"| rtl
        sim -->|pass| rev["SIGN-OFF<br/>code review"]
        rev --> eco["ECO<br/>follow-ups"]
    end
    grader["Grader<br/>you, Claude or Codex"] -.-> gate
    grader -.-> rev
    ver["Verilator"] -.-> sim
```

## How it was built

| Stage | Work | Where |
|---|---|---|
| Problem bank | Statement, testbench, rubric, reference and broken designs for every problem | `problems/` |
| Bank check | Simulates every reference and every broken design | `server/problems/`, `scripts/validate-bank.ts` |
| Session engine | Phases, hints, scores and a clock that stops while a grader works | `server/sessions/` |
| Simulation | Builds and runs Verilator in a temporary folder and reports the first mismatch | `server/sim/` |
| Graders | One interface for self-check, Claude Code and Codex | `server/judge/` |
| Web app | Whiteboard, editor, results, notes and the floorplan | `web/src/` |

## Method

**Plan before code.** Each problem lists the points a sound plan must cover, such as "overlapping matches are detected". The editor opens when all of them are covered. A missing point brings a hint, a second round brings a stronger one, and after the third the point is shown.

**The testbench says where, not why.** A failed run names the test, the clock cycle, the expected value and the value it got, and offers the waveform. Finding the cause stays with you.

**A grader classifies, the app decides.** The AI only says which points a plan covers. The rules in `server/sessions/` turn that into hints and scores, so every grader and the self-check follow the same path.

**The requirement changes at the end.** A follow-up may make the pattern programmable or the clocks unrelated. The code follow-ups come with their own testbench and their own broken designs.

**Progress is a chip.** Every problem is a cell in a floorplan of six blocks, and solving it places the cell:

![The home page: a chip floorplan with one cell per problem, the next problem and the progress](docs/floorplan.png)

| Block | Problems |
|---|---|
| I/O and serial | button debouncer, frame deserializer, JTAG TAP controller, SPI master, I2S transmitter |
| Clocking and CDC | clock divider, glitch-free clock switch, CDC handshake, asynchronous FIFO |
| Flow control | synchronous FIFO, skid buffer, credit-based flow control, AXI-Lite register file, ID ordering buffer |
| Arbitration | round-robin arbiter, stream arbiter, age tracker, FR-FCFS request picker |
| Memory and cache | DRAM bank timing, DRAM refresh, SECDED ECC, LRU cache, write buffer, set-associative write-back cache |
| Datapath and FSM | gates from a 2:1 mux, LFSR, remainder mod 5, sequence detector, complex multiplier |

## Verification

| What is tested | How | Command |
|---|---|---|
| Problem bank | Every reference passes its testbench, and every one of the 221 broken designs fails it | `npm run validate-bank` |
| Server | Session rules, scoring, graders, simulation and notes | `npm test` |
| Web app | Every phase of a session in a simulated browser | `npm test` |
| Types | TypeScript over server, web and scripts | `npm run typecheck` |

CI runs all four on each pull request and each push to `main`.

## Run it

You need Node.js 22.12 or later and a current [Verilator 5](https://verilator.org/guide/latest/install.html). The app is developed with 5.054; the 5.020 that Ubuntu 24.04 ships is too old.

```bash
npm install
npm start          # http://127.0.0.1:5174
```

The `Grader` menu starts at "No AI". To use Claude or Codex, install the [Claude Code](https://code.claude.com/docs/en/setup) or [Codex](https://developers.openai.com/codex/cli) command-line tool and log in. The app calls it with your own account.

Sessions and notes are saved as plain files in `sessions/` and `notes/`.

```
problems/<id>/   statement, rubric, testbench, reference, broken designs, follow-ups
server/          HTTP API, session engine, simulation, graders, notes
web/             React app
shared/          types used by both
tests/           server and web tests
config/          port, timeouts and folders
```

**Add a problem.** [`.claude/skills/add-rtl-problem/`](.claude/skills/add-rtl-problem/SKILL.md) describes the format and the authoring rules, and a coding agent can follow it. `npm run validate-bank` accepts the problem when its reference passes and all its broken designs fail.

## License

Released under the [MIT License](LICENSE).
