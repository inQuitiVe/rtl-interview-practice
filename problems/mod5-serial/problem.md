# Serial Remainder Mod 5

Design a circuit that receives a binary number one bit at a time and continuously reports its remainder when divided by 5, with this exact interface:

```systemverilog
module mod5 (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       din,
  output logic [2:0] rem
);
```

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. After reset no bits have been received, so `rem = 0`.
- `din` is sampled on each rising edge of `clk`. The bits of one binary number arrive in time order, most significant bit first. The number grows by one bit every cycle and has no length limit: the stream may run for thousands of bits.
- After each rising edge (outside reset), `rem` is the value of all bits sampled since reset, taken as one binary number, modulo 5. So `rem` is always between 0 and 4. For example, the bits `1`, `0`, `1`, `1` give `rem` = 1, 2, 0, 1 after the four edges.
- `rem` changes only at a rising edge of `clk` or in reset.
- A reset during a stream ends that number: `rem` returns to 0, and the bits sampled after reset start a new number.
