// Mutant (bank validation): reset clears rem but not the internal state, so the next number continues the old one.
module mod5 (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       din,
  output logic [2:0] rem
);
  logic [2:0] state = 3'd0;
  logic [3:0] doubled;

  always_comb begin
    doubled = {state, din};
    if (doubled >= 4'd5) doubled = doubled - 4'd5;
  end

  always_ff @(posedge clk) state <= doubled[2:0];

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) rem <= 3'd0;
    else        rem <= doubled[2:0];
  end
endmodule
