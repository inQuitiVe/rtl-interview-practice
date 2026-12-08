// Mutant (bank validation): detected is combinational from din, so it rises one cycle early.
module seq_detector (
  input  logic clk,
  input  logic rst_n,
  input  logic din,
  output logic detected
);
  logic [2:0] hist;

  assign detected = ({hist, din} == 4'b1011);

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) hist <= '0;
    else        hist <= {hist[1:0], din};
  end
endmodule
