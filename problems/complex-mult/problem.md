# Complex Multiplier with Three Multipliers

Complex multiplication is a basic step in signal processing, for example in FFTs and digital mixers. Design a combinational multiplier for two complex numbers whose real and imaginary parts are signed `W`-bit integers, using at most three multiplications, with this exact interface:

```systemverilog
module cmult3 #(
  parameter int W = 8
) (
  input  logic signed [W-1:0] a_re,
  input  logic signed [W-1:0] a_im,
  input  logic signed [W-1:0] b_re,
  input  logic signed [W-1:0] b_im,
  output logic signed [2*W:0] p_re,
  output logic signed [2*W:0] p_im
);
```

## Behavior

- The module is purely combinational: there is no clock and no reset.
- `W` is at least 2. The design must work for any such value; it is tested with `W` = 4, 8 and 12.
- All inputs and outputs are two's complement signed integers. The two operands are `a = a_re + j a_im` and `b = b_re + j b_im`.
- `p_re + j p_im` is the exact product `a b`: `p_re = a_re*b_re - a_im*b_im` and `p_im = a_re*b_im + a_im*b_re`, with no rounding, truncation or saturation.
- The outputs are `2W+1` bits wide, which holds every exact result. `2W` bits are not enough: when all four inputs are the most negative value, `-2^(W-1)`, `p_im = 2^(2W-2) + 2^(2W-2) = 2^(2W-1)`, which is one more than the largest `2W`-bit signed value.
- The design may use at most three multipliers: at most three `*` operators whose two operands both depend on the inputs, none of them repeated by a loop or by a function that is called more than once. A `*` between constants, such as `2*W` in a width, does not count. Additions, subtractions and sign extension are free. The limit exists because a multiplier costs far more area than an adder, and the formula above uses four products. The testbench cannot check this rule; the code review does.
