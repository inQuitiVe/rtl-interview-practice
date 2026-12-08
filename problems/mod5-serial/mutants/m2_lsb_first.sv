// Mutant (bank validation): treats the stream as least significant bit first (bit k has weight 2^k mod 5).
module mod5 (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       din,
  output logic [2:0] rem
);
  logic [1:0] k;
  logic [2:0] weight;
  logic [3:0] sum;

  always_comb begin
    case (k)
      2'd0:    weight = 3'd1;
      2'd1:    weight = 3'd2;
      2'd2:    weight = 3'd4;
      default: weight = 3'd3;
    endcase
    sum = rem + (din ? weight : 3'd0);
    if (sum >= 4'd5) sum = sum - 4'd5;
  end

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      rem <= 3'd0;
      k   <= 2'd0;
    end else begin
      rem <= sum[2:0];
      k   <= k + 2'd1;
    end
  end
endmodule
