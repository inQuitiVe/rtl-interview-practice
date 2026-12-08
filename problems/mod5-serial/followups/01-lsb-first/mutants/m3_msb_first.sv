// Mutant (bank validation): treats the stream as most significant bit first (rem = 2 * rem + bit).
module mod5_lsb (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       din,
  output logic [2:0] rem
);
  logic [3:0] doubled;

  always_comb begin
    doubled = {rem, din};
    if (doubled >= 4'd5) doubled = doubled - 4'd5;
  end

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) rem <= 3'd0;
    else        rem <= doubled[2:0];
  end
endmodule
