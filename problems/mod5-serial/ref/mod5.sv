// Reference solution (bank validation only; never shown to the user).
// Appending a bit b to a number n gives 2n + b, so the remainder only needs the previous remainder.
module mod5 (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       din,
  output logic [2:0] rem
);
  logic [3:0] doubled;  // 2 * rem + din, at most 2 * 4 + 1 = 9

  always_comb begin
    doubled = {rem, din};
    if (doubled >= 4'd5) doubled = doubled - 4'd5;
  end

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) rem <= 3'd0;
    else        rem <= doubled[2:0];
  end
endmodule
