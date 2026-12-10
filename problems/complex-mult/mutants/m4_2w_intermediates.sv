// Mutant (bank validation): the products and the output sums are kept at 2W bits ("a W by W
// product is 2W bits") and only sign-extended to 2W+1 at the output. Every exact result except
// one fits in 2W bits, so this is right everywhere except when all four inputs are -2^(W-1):
// p_im = 2^(2W-1) wraps to -2^(2W-1).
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
  localparam int KW = 2 * W;

  logic signed [W:0]    sum_a;   // a_re + a_im
  logic signed [W:0]    dif_b;   // b_im - b_re
  logic signed [W:0]    sum_b;   // b_re + b_im
  logic signed [KW-1:0] k1, k2, k3;
  logic signed [KW-1:0] t_re, t_im;

  assign sum_a = (W + 1)'(a_re) + (W + 1)'(a_im);
  assign dif_b = (W + 1)'(b_im) - (W + 1)'(b_re);
  assign sum_b = (W + 1)'(b_re) + (W + 1)'(b_im);

  assign k1 = KW'(b_re) * KW'(sum_a);
  assign k2 = KW'(a_re) * KW'(dif_b);
  assign k3 = KW'(a_im) * KW'(sum_b);

  assign t_re = k1 - k3;
  assign t_im = k1 + k2;
  assign p_re = (KW + 1)'(t_re);
  assign p_im = (KW + 1)'(t_im);
endmodule
