The pattern is no longer fixed. Build `seq_detector_n` with this exact interface:

```systemverilog
module seq_detector_n #(
  parameter int LEN = 4
) (
  input  logic           clk,
  input  logic           rst_n,
  input  logic [LEN-1:0] pattern,
  input  logic           din,
  output logic           detected
);
```

- `pattern[LEN-1]` is the first bit of the sequence in time and `pattern[0]` the last. `pattern` only changes while `rst_n` is low.
- `LEN` is at least 2.
- Everything else is as before: `detected` is 1 for exactly the cycle after the edge that sampled the last bit of a match, matches may overlap, and bits from before reset never count.
- Any pattern must work, including patterns that start with 0, such as all zeros.
