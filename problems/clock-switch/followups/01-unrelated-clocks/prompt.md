Now `clk0` and `clk1` come from different sources and have no fixed relation: either may be faster, and their phase drifts. `sel` comes from a third clock domain, so it is unrelated to both clocks. Build `clk_switch_async`, with the same ports as `clk_switch`:

```systemverilog
module clk_switch_async (
  input  logic clk0,
  input  logic clk1,
  input  logic rst_n,
  input  logic sel,
  output logic clk_out
);
```

- `sel = 0` selects `clk0`; `sel = 1` selects `clk1`. Both clocks have a 50% duty cycle; `T0` and `T1` are their periods.
- After each change, `sel` holds its new value for at least `4·T0 + 4·T1`.
- `rst_n` is active low and may be synchronous or asynchronous. It is held low for at least 3 periods of the slower clock, and it changes at moments unrelated to both clocks. From one period of the slower clock after `rst_n` falls until it rises, `clk_out` is 0.
- After `rst_n` rises, and after every change of `sel`, `clk_out` is exactly the selected clock from `4·T0 + 4·T1` later on, until `sel` changes again.
- Apart from the moment `rst_n` falls, `clk_out` never glitches: every high pulse is one whole high phase of `clk0` or of `clk1`, and every low time lasts at least half a period of the faster clock.
- Every signal that enters a clock domain from outside it passes through at least two flip-flops of that domain before it is used. The testbench cannot see metastability, so passing it does not prove your synchronizers; check them yourself.

Submit one file.
