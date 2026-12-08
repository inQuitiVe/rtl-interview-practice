The bits now arrive least significant bit first. Build `mod5_lsb` with this exact interface:

```systemverilog
module mod5_lsb (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       din,
  output logic [2:0] rem
);
```

- `din` is sampled on each rising edge of `clk`. The k-th bit sampled after reset (counting from k = 0) has weight 2^k.
- After each rising edge (outside reset), `rem` is the sum of the weighted bits sampled since reset, modulo 5. So `rem` is always between 0 and 4.
- Everything else is as before: after reset `rem = 0`, `rem` changes only at a rising edge of `clk` or in reset, there is no limit on the length of the stream, and a reset during a stream starts a new number.
