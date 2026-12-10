// Reference solution (bank validation only; never shown to the user).
// Three products:
//   k1 = b_re * (a_re + a_im)    k2 = a_re * (b_im - b_re)    k3 = a_im * (b_re + b_im)
//   p_re = k1 - k3 = a_re*b_re - a_im*b_im
//   p_im = k1 + k2 = a_re*b_im + a_im*b_re
// The pre-sums are W+1 bits: a_re + a_im reaches -2^W. The products are 2W+1 bits: k1 reaches
// (-2^W) * (-2^(W-1)) = 2^(2W-1). The final sums are formed at 2W+1 bits; they are exact because
// the true results fit in 2W+1 bits, so any carry out of the top bit is the wrap of an exact sum.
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
  localparam int PW = 2 * W + 1;

  logic signed [W:0]    sum_a;   // a_re + a_im
  logic signed [W:0]    dif_b;   // b_im - b_re
  logic signed [W:0]    sum_b;   // b_re + b_im
  logic signed [PW-1:0] k1, k2, k3;

  // Size casts of signed values sign-extend.
  assign sum_a = (W + 1)'(a_re) + (W + 1)'(a_im);
  assign dif_b = (W + 1)'(b_im) - (W + 1)'(b_re);
  assign sum_b = (W + 1)'(b_re) + (W + 1)'(b_im);

  assign k1 = PW'(b_re) * PW'(sum_a);
  assign k2 = PW'(a_re) * PW'(dif_b);
  assign k3 = PW'(a_im) * PW'(sum_b);

  assign p_re = k1 - k3;
  assign p_im = k1 + k2;
endmodule
