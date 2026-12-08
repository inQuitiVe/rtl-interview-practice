// Mutant (bank validation): the history is cleared after a match, so overlapping matches are missed.
module seq_detector (
  input  logic clk,
  input  logic rst_n,
  input  logic din,
  output logic detected
);
  logic [2:0] hist;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      hist     <= '0;
      detected <= 1'b0;
    end else begin
      detected <= ({hist, din} == 4'b1011);
      hist     <= ({hist, din} == 4'b1011) ? 3'b000 : {hist[1:0], din};
    end
  end
endmodule
