The chip now has four clock sources to choose from. Build `clk_switch4`:

```systemverilog
module clk_switch4 (
  input  logic [3:0] clk,
  input  logic       rst_n,
  input  logic [1:0] sel,
  output logic       clk_out
);
```

- `sel` selects `clk[sel]`. The four clocks have no fixed relation to each other or to `sel`, and each has a 50% duty cycle. `TS` is the period of the slowest of them.
- After each change, `sel` holds its new value for at least `8·TS`.
- `rst_n` is active low and may be synchronous or asynchronous. It is held low for at least `3·TS`, and it changes at moments unrelated to the clocks. From `TS` after `rst_n` falls until it rises, `clk_out` is 0.
- After `rst_n` rises, and after every change of `sel`, `clk_out` is exactly the selected clock from `8·TS` later on, until `sel` changes again.
- Apart from the moment `rst_n` falls, `clk_out` never glitches: every high pulse is one whole high phase of one of the four clocks, and every low time lasts at least half a period of the fastest clock.
- As before, every signal that enters a clock domain from outside it passes through at least two flip-flops of that domain before it is used.

Submit one file.
