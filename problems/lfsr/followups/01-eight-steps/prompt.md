The consumer now takes a full byte of fresh pseudo-random bits every cycle. Build `lfsr8_x8` with this exact interface:

```systemverilog
module lfsr8_x8 (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       en,
  input  logic       load,
  input  logic [7:0] seed,
  output logic [7:0] state
);
```

- Same polynomial, reset value, `load` behavior (including a zero seed), and priority as `lfsr8`.
- On an edge with `en = 1` and `load = 0`, `state` advances by **eight** steps at once: it takes the value `lfsr8` would reach after eight enabled edges. From `8'h01` the first states are `01, 1c, 4b, ...`.
- One clock edge per update: no multi-cycle stepping.

In the design notes, say how deep the next-state logic is and how you would generalize it to N steps.
