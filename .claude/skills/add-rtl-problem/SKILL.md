---
name: add-rtl-problem
description: Use when adding a problem or a follow-up to the RTL Practice problem bank (the problems/ folder of the rtl-practice repo), when turning an interview question, a pasted solution, a topic or a list of topics into bank problems, or when changing an existing problem's statement, testbench, rubric, reference or mutants. Also when the user says "add a problem" or "new follow-up".
---

# Adding a problem to the RTL Practice bank

## Overview

A problem is one folder under `problems/`. The user plans on a whiteboard that an AI grades against a hidden rubric, writes SystemVerilog that a hidden Verilator testbench grades, gets an AI code review, then answers follow-ups. The user can also choose no AI and check their own plan, code and answers against the rubric.

**The statement is the contract.** A problem is right when four things agree with it: the testbench checks exactly what the statement says, the reference and every other correct design pass, each mutant fails for the mistake it models, and the rubric asks only for what the statement makes necessary. Most of the work, and nearly every past correction, is in making those four agree.

All problem content is in English, whatever language the chat is in. Chat with the user in their language.

## Read before writing

| File | Read it when |
|---|---|
| `references/bank-format.md` | Always. Files, fields, what the app rejects, the Markdown subset |
| `references/authoring-rules.md` | Always. The rules for statement, testbench, reference, mutants, rubrics and follow-ups |
| `references/author-brief.md` | Always for the brief template and the review list. Its subagent part when several problems are written at once |
| `problems/seq-detector/` (every file) | Always. The smallest complete problem; imitate its layout |

`references/` and `scripts/` are inside this skill's folder, `.claude/skills/add-rtl-problem/`. Every other path is from the repo root, and every command is run from the repo root.

Needed on the machine: `npm install` done, and Verilator 5 on the PATH (`verilator --version`; the bank was written with 5.054).

## Workflow

Do the steps in order. Steps 2 and 9 wait for the user.

1. **Survey the bank.**
   `npx tsx .claude/skills/add-rtl-problem/scripts/check-bank.ts --list`
   prints every problem with its block, mark, tags and follow-ups. Read the statement and follow-ups of the nearest neighbours. Then decide what the request should become:
   - a **new problem**, when the bank has nothing like it, or has it only as a follow-up that deserves its own whiteboard phase;
   - a **follow-up on an existing problem**, when it is a variant, an extension or a "what goes wrong" question of one;
   - **nothing**, when an existing problem covers it, or it is too small to carry a whiteboard phase (an edge detector). Say so instead of adding it.

   When a request fits both of the first two, the whiteboard decides: if its plan needs different state and different `must` points from the neighbour's, it is a new problem; if it is the neighbour's plan with one rule changed, it is a follow-up. A user who asks for "a problem" gets a new problem unless the bank already covers it.

2. **Agree the spec with the user before writing any file.** Show, per problem: title, difficulty and minutes, the interface, the key rules (especially both-at-once cases and exact timings), and the follow-ups with their type. Then:
   - Where the request leaves a rule open, choose, and mark the choice **(my guess)** so the user can correct it.
   - A question from the user's own interview, or code the user pasted, is kept as they describe it. Point out what you changed to fit the bank (the reset convention, compile errors in pasted code) and ask about anything the code does not settle.
   - A real fork (two reasonable rules that give different designs) is asked as a question, each option with a short example trace.
   - If the user said not to ask, skip the wait: at a fork take the simpler, classic version as the main problem and make the other a follow-up, then put the interface, the rules and every choice in the final report, since the user never saw the spec.

3. **Write the brief** for each problem from `references/author-brief.md`: meta values, exact interface, the rules, tests, mutant ideas, rubric goals, follow-ups. Pick a `block`, and a `mark` no other problem uses.

4. **Set up.** Use a scratch folder outside the repo for briefs, reports and experiments. If the working tree is clean, create a branch `feat/<slug>`. If it holds changes that are not yours, leave them alone: do not stash, switch or reset, and stay on the current branch.

5. **Author each problem**, yourself or one subagent per problem (`references/author-brief.md`). Order inside one problem:
   1. `meta.yaml` 2. `problem.md` 3. `tb/tb.sv` 4. `ref/` 5. two other correct designs in the scratch folder, run against the tb (also for each code follow-up) 6. `mutants/` 7. `rubric.yaml` 8. follow-ups 9. reread `problem.md` against the rubric.
   While writing, run any design file against a testbench with
   `npx tsx .claude/skills/add-rtl-problem/scripts/run-design.ts <tb dir> <design.sv> ...`
   It needs no `meta.yaml` or rubric, and prints the failing tests, the run time and the size of `wave.vcd`. Use it for the reference, the other correct designs and mutants you are trying out. Keep a report file `<id>-report.md` in the scratch folder as you go, also when you author alone: the decisions the brief did not cover, the derivation of each number, and what the testbench cannot check.

6. **Validate each problem.**
   `npx tsx .claude/skills/add-rtl-problem/scripts/validate.ts <id>`
   must print `<id>: OK`. Read the lines under it: each mutant must be caught by the test that names its mistake.
   `npx tsx .claude/skills/add-rtl-problem/scripts/check-bank.ts <id>`
   must end with 0 errors, apart from the problem-count error that step 8 clears. Fix each warning on your problem or explain it in the report. Leave warnings on other problems alone.

7. **Review it as the user will meet it**, with the review list in `references/author-brief.md`. This applies to your own work as much as to a subagent's.

8. **Bank-level checks.** Run `check-bank.ts` with no id. It tells you if the problem count in `tests/server/bank.test.ts` must change: change that one number, then run `npx vitest run tests/server/bank.test.ts`. It also warns about any other test that lists the problems of the bank: add the new id there if the file is tracked and clean, otherwise leave it and tell the user. Run `git status --short` and confirm that only the paths you meant to touch changed.

9. **Report, then wait.** Tell the user (see "The report"). Do not commit, merge, push or restart a server until they say so.

## Commands

| Command | What it does | Time |
|---|---|---|
| `npx tsx .claude/skills/add-rtl-problem/scripts/check-bank.ts [--list] [<id> ...]` | Shape of the whole bank, repeated marks, text and file conventions, the count in the bank test. No simulation | seconds |
| `npx tsx .claude/skills/add-rtl-problem/scripts/run-design.ts <tb dir> <design.sv> ...` | Runs each design file against that testbench as the app runs a submission. Needs no `meta.yaml` | under a minute per design on an idle machine |
| `npx tsx .claude/skills/add-rtl-problem/scripts/validate.ts <id> [<id> ...]` | Simulates the named problems and their code follow-ups: ref passes, every mutant caught | about a minute per testbench set on an idle machine, several on a busy one |
| `npm run validate-bank` | The same for the whole bank | the better part of an hour |

- Validate one problem at a time while writing. A new folder cannot change how another problem simulates, so the whole-bank run is needed only when something shared changed: the Verilator version, `server/sim/`, `server/problems/`, or a convention every testbench uses. Then run one copy, in the background.
- A busy machine makes a run time out or a build fail with "Build timed out". Check `uptime`, and run it again before treating it as real. A testbench that takes more than a second or two on an idle machine is too large.

## Rules that are easy to break

Each of these was broken at least once while the first 29 problems were written. `references/authoring-rules.md` has the full set with the cases.

1. **Nothing the testbench enforces is missing from the statement**: every bound, tolerance and timing, with where the count starts.
2. **Every correct design passes.** Prove it with two other designs built differently from the reference. Do not check don't-care outputs or internal signals.
3. **A mutant that passes is a finding.** Either the testbench has a hole, or the "mistake" is legal. Do not weaken the mutant until it fails.
4. **The statement gives reasons, never implementations**, and never the answer to a whiteboard `must` point.
5. **Rubric points are goals, not techniques.** Hints do not state the answer. The reference meets every code review point.
6. **Discussion points explain the mechanism.** A buzzword alone must not meet a point.
7. **Every number is derived, and confirmed by simulation when it comes from the design's behaviour.**
8. **Markdown subset only**: no tables, no code block inside a list item, no italics, no links.
9. **New follow-ups take the next free number.** Never renumber or reorder existing ones.
10. **No `companies` field unless the user names the company and where the attribution comes from.** Ask; never guess.
11. **What simulation cannot see** (a synchronizer, a Gray-coded crossing) goes into the statement and the whiteboard rubric, not into a mutant, and into the report as unchecked.
12. **One file per submission.** Helper modules live in the ref and in every mutant, never in the testbench.

## Git and the running app

- Stage only what you wrote: `git add problems/<id>` and `tests/server/bank.test.ts` when the count line is its only change. Never `git add -A`. Leave `config/settings.json` and anyone else's changes out.
- If a file you had to touch already held someone else's uncommitted changes, do not stage it. Tell the user which line in it is yours, so it goes in with their change.
- Commit message in the repo's style: `feat: add the <name> problem and its follow-ups`, or `feat: add the <problem> follow-up that <what it asks>`.
- Commit, merge and push are three separate decisions of the user.
- The app reads the bank at server start, so the new problem shows up after a restart. Restart only a server you started, or when the user asks. Before a restart, check for a session in progress: one that is open on a problem whose follow-up list changed will break at the changed position, so tell the user to start a new session of that problem.

## The report

In the user's language, short, in this order:

1. A table: problem, difficulty and minutes, tests and mutants, follow-ups with their type. If the user did not see the spec in step 2, add the interface and the key rules under it.
2. Validation, with what was actually run: `validate.ts` per problem, `check-bank.ts`, the bank test. Say plainly if the whole bank was not simulated.
3. What you decided or changed beyond the agreed spec, including rules an author added. For each number in a follow-up, the result and how it was confirmed. The full derivations stay in the report file; offer them.
4. Limits the user should know when practising: what the testbench cannot check, timings that are judged exactly, a follow-up that restricts a rule of the main problem.
5. What waits for the user: the whiteboard rubrics to review (give the paths), and the commit.

## Common mistakes

| Mistake | Instead |
|---|---|
| Writing files before the user has seen the spec | Step 2. A wrong guess about the interview's rule costs a whole problem |
| Fixing a textbook "error" in a question the user was really asked | Keep the user's behaviour; put the textbook version in a follow-up |
| Running the whole-bank validation to check one new problem, or several at once | `validate.ts <id>`; at most five simulations on the machine |
| Trusting an author's "DONE: OK" | Read the statement, the added rules and the validation lines yourself |
| A discussion point like "mentions metastability" | The sequence of events, or the derivation with its result |
| A bound in the testbench that the statement only calls "a few cycles" | State the number; the statement's bound is the tighter one |
| Leaving a half-written problem folder in `problems/` | The app cannot start with one. Finish it or remove it before you stop |
| Inserting a follow-up between existing ones | Next free number, at the end |
| Adding the user's target company as `companies` | Ask first, with the source |
