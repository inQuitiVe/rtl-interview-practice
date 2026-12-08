# Button Debouncer

A mechanical button bounces for a while when pressed or released, and its signal is not synchronous to your clock. Design a debouncer with this exact interface:

```systemverilog
module debounce #(
  parameter int STABLE_CYCLES = 4
) (
  input  logic clk,
  input  logic rst_n,
  input  logic btn_in,
  output logic btn_out
);
```

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. After reset, `btn_out = 0`. `btn_in` is 0 during reset.
- `btn_in` is asynchronous to `clk`: it can change at any time.
- `STABLE_CYCLES` is at least 2.
- Count the rising edges of `clk` that sample a new value of `btn_in`, starting at 1 for the first edge that sees it. When `btn_in` changes to a new value and holds it, `btn_out` takes that value right after edge number `STABLE_CYCLES`, `STABLE_CYCLES + 1`, `STABLE_CYCLES + 2`, or `STABLE_CYCLES + 3` (the slack is for synchronizer flip-flops).
- A change of `btn_in` that lasts fewer than `STABLE_CYCLES` edges (a bounce or a glitch) must never change `btn_out`, however many of them come in a row.
- `btn_out` only ever changes to the value `btn_in` currently holds, and never more than once per settled change.
