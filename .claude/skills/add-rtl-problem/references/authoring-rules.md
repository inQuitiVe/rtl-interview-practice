# Authoring rules

Each rule below exists because a problem written without it had to be corrected. The case is given in brackets where it helps to recognise the mistake.

Contents: statement, testbench, reference, mutants, whiteboard rubric, code review rubric, discussion follow-ups, code follow-ups, numbers, what simulation cannot check.

## Statement (`problem.md`)

1. **It is a precise spec.** Every rule the testbench checks is written in the statement: levels, which edge, bit order, timing in clock cycles, what happens at reset and at a second reset in the middle of use. Naming a standard is context only. "As in standard I2S" is not a rule.
2. **Define the timing words once.** Say what "the cycle after an edge" or "B at least T after A" means in this problem, then use the same words everywhere. [A refresh brief said both "blocked for T cycles" and "REF to REF is T edges". The two differ by one cycle.]
3. **Every bound the testbench enforces is in the statement, and the statement's bound is the tighter one.** If the tb allows 30 cycles, the statement may say 10, never "a few". [An async FIFO statement said flags may "lag a few cycles" while the tb failed designs after 20.] For a progress bound, say where the count starts.
4. **Say what is don't-care.** Outputs that may hold any value (data while `valid = 0`, an index while `pick_valid = 0`, `mosi` after the last bit) and inputs that must be ignored (a payload while its valid is 0). The tb then drives junk on ignored inputs and does not check don't-care outputs.
5. **Say what the environment guarantees.** For example "`alloc_idx` is always an invalid entry", "the master keeps its valids at 0 during reset". The tb only ever drives legal traffic, and the design need not check it.
6. **Where the user may choose, say so, and the tb accepts every choice.** [Whether a credit returning this cycle may be used in the same cycle.]
7. **Give the reason for a rule that encodes a design concern**: a timing limit, an ordering rule, a hazard, an error case. One short sentence on the physical, protocol or system reason. The user asked for this on 2026-12-10: interviewers ask "what could go wrong here?" and the mechanism has to be learned from the problem. Never explain how to implement.
8. **Do not answer the whiteboard.** The statement says what the module does, seen from its ports, and why the rule exists. It does not say by what means a design gets there. A `must` point may take a behaviour from the statement as its goal, because the grader gives no credit for repeating the statement: the user has to show how their design achieves it. After writing the rubric, reread the statement and cut any sentence that gives that "how". [`problems/ecc-secded/problem.md` keeps the rule "two bits flipped: `dec_uncorrectable = 1`" and its reason, that a decoder would otherwise "correct" a third, wrong bit and the bad data would be used silently. What was cut is the explanation of how one flip is told from two with an overall parity bit, because that is the `must` point `one-vs-two`.]
9. **A question the user was asked in a real interview keeps the behaviour the user confirmed**, including where it differs from the textbook design. The textbook version goes into a follow-up. [A deserializer that waits for the stop bit instead of flagging a framing error. The real UART became the follow-up.]
10. **Facts about real standards and products are not stated as facts.** Give numbers as the problem's own assumptions ("Suppose tREFI = 7.8 us and ...") and say the rules are simplified.
11. Plain, short sentences in sentence case. "For example", not "e.g.". An example trace goes in a fenced block (see `problems/rr-arbiter/followups/02-unserved-first/prompt.md`).

## Testbench (`tb/tb.sv`)

1. **Reuse the reporting scheme of an existing tb**: `begin_test(name)`, `flag(expected, got)` that records the first failure of the current test, one `TEST` line per test at the end, then `DONE` and `$finish`. `problems/seq-detector/tb/tb.sv` is the smallest. `problems/rr-arbiter/tb/tb.sv` checks against a reference model every cycle. `problems/skid-buffer/tb/tb.sv` does valid/ready traffic. `problems/age-tracker/tb/tb.sv` runs several parameter sets.
2. **One test is one scenario**, named in snake_case after what it checks (`reset_state`, `dealloc_middle`, `back_to_back_frames`). Cover the categories that apply: reset, basic, boundary, illegal or ignored input, concurrency (two things in one cycle), flow control, random. A failing test name is the only thing the user sees first, so it should say what is wrong.
3. **Each stated rule is checked by some test, and nothing else is checked.** Every design that meets the statement passes. Do not check the `ready` of an input whose `valid` is 0, internal signals, or a latency the statement does not fix.
4. **At least one randomized test against a model inside the tb**, long enough to reach the corner cases, with random stalls and back-pressure for streams. Runs must be reproducible: no seeding from time.
5. **No races.** Drive every input the design samples away from the sampling edge (on `negedge clk`, or a small delay after the edge), never in the same time step as `posedge clk`. Sample registered outputs a small delay after the edge. Sample combinational outputs after the inputs have settled, not at the edge where they change. Some older testbenches pull `rst_n` low right after a rising edge; that is safe for the reset itself only, so do not copy it for anything that changes together with reset, such as a configuration input.
6. **Reset inside each test**, hold it at least two cycles, and check the reset state. Include a test that resets in the middle of traffic. [`reset_state` alone did not catch a design that kept a waiting word across reset.]
7. **Parameters.** If the module has parameters, instantiate the DUT once per parameter set in the one tb, and give test names a prefix or suffix per set (`n5w2_`, `_w8`). Include a small set, a non-power-of-two set where allowed, and one that differs from the defaults in width, so a hard-coded width or counter size fails. A tb-chosen constant (an ID code, a divisor) catches hard-coded defaults. **The statement promises only the range the tb runs**: run the smallest value the statement allows, or raise the statement's bound to the smallest value you run.
8. **A hang becomes a FAIL line.** If the tb ever waits for the design (a `wait`, an `@` on a DUT output, a loop until `valid`, `ready` or `done`), add a watchdog that flags the current test and still prints the results and `DONE` (see `problems/mux-logic/tb/tb.sv`). Without it the user sees only "timeout". A tb that only counts its own clock edges cannot hang and needs none.
9. **Keep the run small**: 10^4 to 10^5 cycles or vectors in total, about a second on an idle machine and well inside the 10 s limit, a `wave.vcd` under about 5 MB. Prefer random sampling to an exhaustive sweep beyond that. Verilator ignores `$dumpoff` and the scope arguments of `$dumpvars`; to keep a large sweep out of the wave, wrap that instance in `/* verilator tracing_off */` and `/* verilator tracing_on */` (see `problems/complex-mult/tb/tb.sv`).
10. **Fairness check, required for every tb, including each code follow-up's.** Write at least two other correct designs in the scratch folder, built differently from the ref (the other reset style, a different structure such as a matrix instead of ranks, an extra legal register stage, each legal choice the statement leaves open). Run them with `run-design.ts`. All must pass every test. A correct design that fails means the tb or the statement is wrong, not the design.

## Reference (`ref/<topModule>.sv`)

- Written from scratch, one file, clean and readable, with a header comment saying it is the reference and its idea in one line. No code from outside sources.
- Passes every test. Aim for no warnings under `verilator --lint-only -Wall -Wno-DECLFILENAME --top-module <topModule>`, since the user's own file is linted the same way.
- It must meet every `code_review` point of the rubric.

## Mutants (`mutants/m<N>_<mistake>.sv`)

1. **Each is a mistake a candidate really makes**: an off-by-one, the wrong edge, a forgotten simultaneous case, one of two things dropped when both happen, a stale value, a missing reset of one register. Not a syntax error and not a silly change. A header comment names the mistake.
2. 3 to 6 per tb. Each compiles, and each **fails for the reason it models**: among the failing tests that the validator prints there is a scenario test named after this mistake, in every parameter set where the mistake can show. A mutant caught only by random tests, or by its named test in one parameter set only, means a test is missing or too weak.
3. **No two mutants are the same mistake.** Each models a different error and has its own scenario test that it fails. Two mutants with the same list of failing tests are one mistake written twice: replace one. Conversely, a scenario test that no mutant needs is a sign that a mutant is missing.
4. **A mutant that passes is a finding, not a nuisance.** Either the tb has a hole (add the rule to the statement and a test for it), or the "mistake" is legal behaviour under the statement (drop the mutant). [Sampling MISO at the clock edge where `sclk` falls was legal. A UART that sampled at the start of each bit passed until the statement added timing jitter on the line.]
5. **A mutant must be reachable.** A bug that only shows in a state the legal traffic never reaches is not a mutant. [A credit bug "while the buffer is full": in a correct loop nothing is in flight then.]
6. The validator needs a design that the tb can separate from the ref. Things simulation cannot show are not mutants (see the last section).

## Whiteboard rubric

1. **A point says what must be achieved, not which technique to use**, so another correct approach passes. "Full and empty can be told apart", not "add one extra pointer bit". The grader is told to accept any approach that achieves the goal and to give no credit for restating the statement.
2. `must` points are the three or four things without which the design is wrong or the plan is not a plan. `plus` points are tradeoffs, cost, scaling, alternatives.
3. **Two hints per point.** The first is a nudging question, often a concrete input to try. The second is more pointed. Neither states the answer, because the `point` text itself is shown after the third failed round. Each must also make sense to a user who did not miss the point: without an AI, the hints of every `must` point are shown as questions before the user has seen the points.
   A point of any rubric (whiteboard, code review, discussion) must be something a user can judge in their own work, because without an AI the user sees all of them and ticks what their work covers.
4. Things simulation cannot check belong here as `must` points: a synchronizer, Gray-coded crossing, a glitch-free output, a registered output.
5. The user reviews every new whiteboard rubric. Name the file in your report.

## Code review rubric

- 4 or 5 points on RTL quality that a testbench cannot see: non-blocking assignments in sequential logic, no inferred latch, widths derived from parameters, an output that comes straight from a register, named states.
- **The reference meets every point.** [A "divisor is a named constant" point that the reference itself did not meet.]
- **No point penalises a design the statement allows.** [A point requiring `out_data` to load only on acceptance, which the statement never asked for.]

## Discussion follow-ups

1. Each new problem has at least one, on "what can go wrong here" or "what would you optimize". This is the part the user most wants to practise.
2. **The prompt** is 1 to 4 sentences, may give numbers, and can be answered at a whiteboard in 5 to 10 minutes. Code in a prompt goes in a fenced block at the left margin.
3. **Each point names the mechanism or the derivation, not a label.** The sequence of events that makes the problem happen, or the steps and the result. An answer that only says the buzzword ("use Gray code", "starvation", "add ECC") must not meet the point; one that explains how it happens must. Where the usual interview answer is imprecise but shows the mechanism, say in the point that it counts. See `problems/async-fifo/followups/02-gray-pointers/rubric.yaml`.
4. 3 to 5 points. Do not repeat what an existing follow-up of the same problem already asks.

## Code follow-ups

1. Their own `topModule` name, their own tb, ref and 3 or more mutants, written to the same rules as the main problem's (fairness check, mutants, run size). The prompt repeats the full interface and states every rule that differs from the main problem, then "everything else is as in `<main module>`".
2. They build on the main design: the same ports plus the new ones where possible, since the editor opens with the user's earlier code.
3. No AI review runs on them. Anything the tb cannot see must be said in the prompt, and reported to the user as unchecked.
4. If a rule of the main problem makes the follow-up ill-defined, restrict the follow-up and say so. [With unrelated clocks, changing `sel` back in the middle of a switch can overlap the two clocks, so those follow-ups hold `sel` still during a switch.]

## Numbers

- Every number in a prompt, a rubric point or an example is derived step by step, and the derivation is kept in the report file in the scratch folder.
- A number that comes out of the design's behaviour (a latency, a minimum credit count, a FIFO depth, a clock tolerance) is also **confirmed by a small simulation or script** in the scratch folder, using the reference where possible. State the convention the answer depends on, and accept the off-by-one neighbour in the rubric when the convention is a free choice. [34 bits in a brief was 33 when computed. A UART tolerance derived as about 4.6% simulated as +5.6% and -4.4%.]
- Worked examples in the statement are checked by hand or by running the reference.

## What simulation cannot check

Zero-delay, two-state simulation with Verilator does not show:

- metastability, so a missing synchronizer passes;
- a binary pointer crossing clock domains, or one synchronizer stage too few;
- glitches on combinational outputs, except zero-width ones that this Verilator version happens to show;
- an out-of-bounds array write, which Verilator ignores.

For each such requirement: state it in the statement or prompt, cover it with a whiteboard `must` point or a `code_review` point where the problem has one, do not write a mutant for it, and list it in the report under "not checked by the testbench".
