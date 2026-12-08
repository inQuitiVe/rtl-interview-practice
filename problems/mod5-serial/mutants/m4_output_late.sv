// Mutant (bank validation): rem is a registered copy of the state, so it shows the result one cycle late.
module mod5 (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       din,
  output logic [2:0] rem
);
  logic [2:0] state;
  logic [3:0] doubled;

  always_comb begin
    doubled = {state, din};
    if (doubled >= 4'd5) doubled = doubled - 4'd5;
  end

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      state <= 3'd0;
      rem   <= 3'd0;
    end else begin
      state <= doubled[2:0];
      rem   <= state;
    end
  end
endmodule
