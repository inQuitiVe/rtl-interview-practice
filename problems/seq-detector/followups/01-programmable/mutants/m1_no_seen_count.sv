// Mutant (bank validation): no count of bits since reset, so the reset value of the history can fake a match.
module seq_detector_n #(
  parameter int LEN = 4
) (
  input  logic           clk,
  input  logic           rst_n,
  input  logic [LEN-1:0] pattern,
  input  logic           din,
  output logic           detected
);
  localparam int CW = $clog2(LEN + 1);

  logic [LEN-2:0] hist;
  logic [CW-1:0]  seen;  // bits sampled since reset, saturating at LEN

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      hist     <= '0;
      seen     <= '0;
      detected <= 1'b0;
    end else begin
      detected <= ({hist, din} == pattern);
      hist     <= (LEN - 1)'({hist, din});  // shift din in, keep the newest LEN-1 bits
      if (seen != CW'(LEN)) seen <= seen + 1'b1;
    end
  end
endmodule
