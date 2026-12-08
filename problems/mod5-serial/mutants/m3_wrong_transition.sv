// Mutant (bank validation): one entry of the hand-written transition table is wrong (remainder 4, bit 0 gives 4, not 3).
module mod5 (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       din,
  output logic [2:0] rem
);
  logic [2:0] nxt;

  always_comb begin
    case ({rem, din})
      4'b0000: nxt = 3'd0;
      4'b0001: nxt = 3'd1;
      4'b0010: nxt = 3'd2;
      4'b0011: nxt = 3'd3;
      4'b0100: nxt = 3'd4;
      4'b0101: nxt = 3'd0;
      4'b0110: nxt = 3'd1;
      4'b0111: nxt = 3'd2;
      4'b1000: nxt = 3'd4;  // wrong: 8 mod 5 is 3
      4'b1001: nxt = 3'd4;
      default: nxt = 3'd0;
    endcase
  end

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) rem <= 3'd0;
    else        rem <= nxt;
  end
endmodule
