# The brief, and handing a problem to an author

The brief is the spec the user agreed to, written down before any problem file. Write one per problem even when you author the problem yourself: it is what you review the result against. With several problems, each goes to its own author (a subagent) with its brief.

## Brief template

Save it in the scratch folder as `brief-<id>.md`. Fill every section. Where you leave a choice to the author, say so; an open point that you did not notice comes back as a rule the author invented.

````markdown
# Problem brief: <id>

Report path: <scratch>/<id>-report.md
Scratch folder for experiments: <scratch>/<id>-work/

## meta.yaml values
id `<id>`; title `<Title>`; difficulty `<easy|medium|hard>`; block `<block>`; mark `<MARK>`;
tags `[<tag>, <tag>]`; suggestedMinutes `<n>`; topModule `<top_module>`. No `companies` field.

## Interface (exact)
```systemverilog
module <top_module> #( ... ) ( ... );
```

## Behavior the statement must state
- <one rule per bullet: reset state, each operation, both-at-once cases, what is ignored,
  what is don't-care, what the environment guarantees, each timing in clock cycles>
- <for a rule that encodes a design concern: the reason, in one sentence>
- <where the user may choose: "left to the candidate; the tb accepts both">

## Tests to include (adapt names if needed)
- `reset_state` ...
- `<scenario>` (<what it drives, what it checks>) ...
- `random_...` (checked every cycle against a model that ...)
Parameter sets: <defaults>, <a small one>, <one that breaks hard-coded widths>.

## Mutant ideas (3 to 5 the tb catches)
- <a realistic mistake> ...

## Whiteboard rubric (word it yourself, as goals)
- must: ...
- plus: ...

## Follow-up 01-<slug> (type: code)
title `<Title>`; topModule `<top_module_x>`; ports: same as the main module plus ...
Prompt: <the new rule, and how it differs from the main problem>.
Own tb (include `<test>`, ...), ref, 3 or more mutants (for example: ...).

## Follow-up 02-<slug> (type: discussion)
title `<Title>`. Prompt idea: "<1 to 4 sentences>"
Points (derive every number; confirm <which> by simulation):
1. <the mechanism or derivation, with its steps> ...
````

For follow-ups added to existing problems, the brief lists the new folders (with the next free numbers), says that no existing file may change, and tells the author to read the problem's statement, rubric and existing follow-ups first so the new ones build on them and do not repeat them.

## Prompt for an author subagent

Send one author per problem. Replace the angle brackets; keep the scope section word for word, because a subagent does not inherit your permissions or your judgment about what is in scope.

```text
You are adding one new problem to the problem bank of a personal RTL interview-practice app
(SystemVerilog, graded by hidden Verilator testbenches). Repo root: <absolute path, quoted if it
has spaces>.

Read these first. They are your requirements:
1. <repo>/.claude/skills/add-rtl-problem/SKILL.md, then both files it names in references/
   (bank-format.md and authoring-rules.md). Follow them. Skip the parts of SKILL.md about talking
   to the user, git and the server: the orchestrator does those.
2. <scratch>/brief-<id>.md: this problem's id, interface, behaviour, tests, mutants, rubric and
   follow-ups. Use its values exactly. Where it is silent, decide, state the rule in the problem
   text, and list the decision in your report.
3. The example files that authoring-rules.md points to, starting with problems/seq-detector/.

<n> other authors are adding <ids> in the same checkout at the same time. Their folders may be
half-written. Validate only your own problem:
  npx tsx .claude/skills/add-rtl-problem/scripts/validate.ts <id>
  npx tsx .claude/skills/add-rtl-problem/scripts/check-bank.ts <id>
Errors that name another author's problem are not yours. While writing, run any design against a testbench with
  npx tsx .claude/skills/add-rtl-problem/scripts/run-design.ts <tb dir> <design.sv> ...
The machine is busy: if a run times out, run it once more before treating it as a real failure.

Scope. You may create and edit files only inside problems/<id>/, your scratch folder
<scratch>/<id>-work/ and your report file. You may run the three commands above and verilator.
Do NOT do any of the following, even if it seems a natural next step:
- any git command that writes (add, commit, push, switch, stash, restore, reset, checkout);
- npm run dev, npm run start, any build or server, or the whole-bank npm run validate-bank;
- create or edit any file outside your scope, including other problems, tests/, server/, web/,
  docs/, config/, sessions/, scripts/, AGENTS.md, CLAUDE.md and the skill itself;
- copy code from the internet or any outside source;
- dispatch subagents.
If you want to do one of these, stop and put it in your report. The orchestrator decides.

Write the full report to <scratch>/<id>-report.md:
- the files you created;
- every test: its name, what it drives, what it checks;
- every mutant: the mistake it models and the tests it fails;
- the other correct designs you ran against each testbench, how each differs from the
  reference, and the result;
- the lines validate.ts printed for your problem, and the check-bank.ts result;
- each number in a prompt or rubric point, with its derivation and the simulation that confirms it;
- the run time and wave.vcd size of each testbench;
- what the testbench cannot check;
- every rule you added that the brief did not have, every place you departed from the brief,
  and anything in the brief you found unclear or wrong.

Your final reply is only: status (DONE, DONE_WITH_CONCERNS or BLOCKED), the one-line validation
result, and your concerns.
```

## Running several authors

- **At most five simulations on the machine at once.** Start the next author when one finishes. More than that, and builds time out for everyone.
- Authors never run the whole-bank validation, and never restart or build the app.
- A fact one author finds that affects the others (a renderer limit, a Verilator quirk) is sent to the authors still running, and added to `authoring-rules.md` afterwards.
- When all have reported, run `git status --short` and confirm that only the intended folders changed.

## Reviewing what comes back

An author's report is a claim. Check the files. For each problem:

1. **Read `problem.md` as the user will**, with no brief beside it. Is every rule there, is anything ambiguous by one cycle, does it answer a `must` point of the rubric?
2. **Read the report's list of added rules and departures.** Each is either right, in which case it must be stated in the problem text, or it is undone. An author who "fixed" your brief is often correct: check before reverting.
3. **Statement against testbench.** For each bound, tolerance and constant in the tb, find the sentence in the statement that states it.
4. **Reference against statement.** Walk the reference through the both-at-once cases and one worked example by hand.
5. **Rubrics.** Whiteboard points are goals with two hints that do not give the answer. The reference meets every code review point. No point penalises a legal design. Discussion points explain mechanisms.
6. **Numbers.** Recompute each one yourself; compare with the author's derivation and simulation.
7. **Validation lines.** The ref passes, every mutant is caught, and each by the test that names its mistake.
8. Run `check-bank.ts` on the whole bank once all authors are done.

Fix small things yourself. Send a larger change back to the author that has the context, then review again.
