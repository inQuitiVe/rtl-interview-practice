# Clock-Domain Crossing Handshake

Move data words, one at a time, from one clock domain to another where the two clocks are unrelated. Design it with this exact interface:

```systemverilog
module cdc_handshake #(
  parameter int WIDTH = 8
) (
  input  logic             src_clk,
  input  logic             src_rst_n,
  input  logic             src_valid,
  input  logic [WIDTH-1:0] src_data,
  output logic             src_ready,
  input  logic             dst_clk,
  input  logic             dst_rst_n,
  output logic             dst_valid,
  output logic [WIDTH-1:0] dst_data
);
```

## Behavior

- `src_clk` and `dst_clk` are unrelated: either may be faster, and their phase drifts. `src_valid`, `src_data`, and `src_ready` belong to the `src_clk` domain; `dst_valid` and `dst_data` belong to the `dst_clk` domain.
- Both resets are active-low, asserted together at start-up, each held for at least two cycles of its own clock.
- Source side: a word is accepted on a rising edge of `src_clk` when `src_valid = 1` and `src_ready = 1`. The source may change `src_data` in any cycle after that, so the design must not rely on it afterwards.
- `src_ready` may be 0 for a few cycles after reset, but must be 1 within 10 `src_clk` cycles. After an accepted word, `src_ready` stays 0 until the destination has received that word, then returns to 1.
- Destination side: for every accepted word, `dst_valid` is 1 for exactly one `dst_clk` cycle, with `dst_data` holding that word in the same cycle. Words arrive in order, each exactly once. At all other times `dst_valid` is 0.
- There is no backpressure from the destination; it always takes the word.
