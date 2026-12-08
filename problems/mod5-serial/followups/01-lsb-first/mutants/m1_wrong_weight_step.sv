// Mutant (bank validation): the weight after 3 is 2 instead of 1, so the weights go 1, 2, 4, 3, 2, 4, 3, ...
module mod5_lsb (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       din,
  output logic [2:0] rem
);
  logic [2:0] weight;
  logic [3:0] sum;

  always_comb begin
    sum = {1'b0, rem} + (din ? {1'b0, weight} : 4'd0);
    if (sum >= 4'd5) sum = sum - 4'd5;
  end

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      rem    <= 3'd0;
      weight <= 3'd1;
    end else begin
      rem <= sum[2:0];
      case (weight)
        3'd1:    weight <= 3'd2;
        3'd2:    weight <= 3'd4;
        3'd4:    weight <= 3'd3;
        default: weight <= 3'd2;  // wrong: 3 * 2 mod 5 is 1
      endcase
    end
  end
endmodule
