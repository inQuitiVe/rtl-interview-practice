// Mutant (bank validation): the pre-sum wires are declared without `signed`. The sums themselves
// have the right bits, but the casts in front of the multipliers then zero-extend them, so a
// negative pre-sum is multiplied as a large positive number.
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

  logic [W:0]           sum_a;   // a_re + a_im
  logic [W:0]           dif_b;   // b_im - b_re
  logic [W:0]           sum_b;   // b_re + b_im
  logic signed [PW-1:0] k1, k2, k3;

  assign sum_a = (W + 1)'(a_re) + (W + 1)'(a_im);
  assign dif_b = (W + 1)'(b_im) - (W + 1)'(b_re);
  assign sum_b = (W + 1)'(b_re) + (W + 1)'(b_im);

  assign k1 = PW'(b_re) * PW'(sum_a);
  assign k2 = PW'(a_re) * PW'(dif_b);
  assign k3 = PW'(a_im) * PW'(sum_b);

  assign p_re = k1 - k3;
  assign p_im = k1 + k2;
endmodule
