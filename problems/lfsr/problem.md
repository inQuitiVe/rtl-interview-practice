# 8-bit LFSR

Build an 8-bit linear-feedback shift register that steps through all 255 nonzero states. Design it with this exact interface:

```systemverilog
module lfsr8 (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       en,
  input  logic       load,
  input  logic [7:0] seed,
  output logic [7:0] state
);
```

## Behavior

- One step uses the polynomial x^8 + x^6 + x^5 + x^4 + 1: the register shifts left and the new bit 0 is `state[7] ^ state[5] ^ state[4] ^ state[3]`. Starting from `8'h01`, the first states are `01, 02, 04, 08, 11, 23, 47, 8e`.
- `rst_n` is an active-low asynchronous reset. In reset, `state` is `8'h01`.
- On each rising edge of `clk`:
  - if `load = 1`, `state` takes `seed`, except that a `seed` of zero loads `8'h01`;
  - otherwise, if `en = 1`, `state` takes one step;
  - otherwise, `state` holds.
- `state` is a register output: it only changes on a rising edge of `clk` or in reset.
