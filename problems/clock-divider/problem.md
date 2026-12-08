# Clock Divider with 50% Duty Cycle

Design a clock divider whose output has a period of `N` input clock cycles and a duty cycle of exactly 50%, for odd as well as even `N`, with this exact interface:

```systemverilog
module clk_div #(
  parameter int N = 3
) (
  input  logic clk,
  input  logic rst_n,
  output logic clk_out
);
```

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. While `rst_n` is low, `clk_out` is 0.
- `N` is at least 2. Assume `clk` itself has a 50% duty cycle.
- After reset, `clk_out` starts toggling within `2N` cycles of `clk`. From then on, every period of `clk_out` is exactly `N` periods of `clk`, and `clk_out` is high for exactly half of it: `N/2` periods of `clk`, which for odd `N` includes half a period.
- `clk_out` must be clean: exactly one rising and one falling edge per period, with no glitches.
- The phase of `clk_out` relative to `clk` is up to you.
