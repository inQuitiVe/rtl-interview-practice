# Glitch-Free Clock Switch

Design a switch that moves a clock output from one clock to another without ever producing a glitch, with this exact interface:

```systemverilog
module clk_switch (
  input  logic clk0,
  input  logic clk1,
  input  logic rst_n,
  input  logic sel,
  output logic clk_out
);
```

## Clocks

- `clk0` and `clk1` come from the same source. `clk1` is `clk0` divided by an even number `M` of at least 2: it is high for `M/2` periods of `clk0`, then low for `M/2`, and each of its edges falls on a rising edge of `clk0`. `clk0` has a 50% duty cycle.
- `M` is fixed, but your design must work for any such `M`. Below, `T0` and `T1` are the periods of `clk0` and `clk1`.
- `sel` comes from a register clocked on the rising edge of `clk0`: it changes only just after a rising edge of `clk0`, and it may change at any such moment, even while a switch is still in progress.

## Behavior

- `sel = 0` selects `clk0`; `sel = 1` selects `clk1`.
- `rst_n` is active low and may be synchronous or asynchronous. It is held low for at least `3·T1` and changes only just after a rising edge of `clk0`. From `T1` after `rst_n` falls until it rises, `clk_out` is 0.
- After `rst_n` rises, and after every change of `sel`, `clk_out` is exactly the selected clock from `3·T0 + 3·T1` later on, until `sel` changes again.
- Apart from the moment `rst_n` falls, `clk_out` never glitches, also in the middle of a switch:
  - every high pulse of `clk_out` is one whole high phase of `clk0` or of `clk1`: it starts at that clock's rising edge and ends at its next falling edge;
  - every low time of `clk_out` lasts at least half a period of `clk0`.
- During a switch, `clk_out` may stay low for a while.
