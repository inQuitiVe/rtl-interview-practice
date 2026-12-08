# Sequence Detector

Design a detector for the bit sequence `1011` on a serial input, with this exact interface:

```systemverilog
module seq_detector (
  input  logic clk,
  input  logic rst_n,
  input  logic din,
  output logic detected
);
```

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. After reset, `detected = 0` and no earlier bits count toward a match.
- `din` is sampled on each rising edge of `clk`. The bits are received in time order: `1`, then `0`, then `1`, then `1`.
- `detected` is 1 for exactly one cycle: the cycle right after the rising edge that sampled the last bit of a match. In every other cycle it is 0.
- Matches may overlap: the input `1011011` contains two matches, so `detected` pulses twice.
