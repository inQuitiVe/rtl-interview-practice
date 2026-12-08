// Reference solution (bank validation only; never shown to the user).
// Bit k has weight 2^k mod 5, which cycles 1, 2, 4, 3. A 2-bit phase counter selects the weight.
module mod5_lsb (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       din,
  output logic [2:0] rem
);
  logic [1:0] phase;
  logic [2:0] weight;
  logic [3:0] sum;

  always_comb begin
    case (phase)
      2'd0:    weight = 3'd1;
      2'd1:    weight = 3'd2;
      2'd2:    weight = 3'd4;
      default: weight = 3'd3;
    endcase
    sum = {1'b0, rem} + (din ? {1'b0, weight} : 4'd0);
    if (sum >= 4'd5) sum = sum - 4'd5;
  end

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      rem   <= 3'd0;
      phase <= 2'd0;
    end else begin
      rem   <= sum[2:0];
      phase <= phase + 2'd1;
    end
  end
endmodule
