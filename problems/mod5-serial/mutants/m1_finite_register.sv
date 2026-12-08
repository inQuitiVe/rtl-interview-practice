// Mutant (bank validation): the whole number is kept in a 16-bit register, so long streams overflow it.
module mod5 (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       din,
  output logic [2:0] rem
);
  logic [15:0] num;
  logic [15:0] num_next;

  assign num_next = {num[14:0], din};

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      num <= '0;
      rem <= 3'd0;
    end else begin
      num <= num_next;
      rem <= 3'(num_next % 5);
    end
  end
endmodule
