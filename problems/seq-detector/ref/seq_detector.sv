// Reference solution (bank validation only; never shown to the user).
// The last three bits are kept; a register of zeros cannot fake a match because the pattern starts with 1.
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
      hist     <= {hist[1:0], din};
    end
  end
endmodule
