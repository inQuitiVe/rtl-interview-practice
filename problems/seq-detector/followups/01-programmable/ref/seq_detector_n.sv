// Reference solution (bank validation only; never shown to the user).
// A match needs LEN bits sampled since reset, so a reset value of the history can never fake one.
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
      detected <= (seen >= CW'(LEN - 1)) && ({hist, din} == pattern);
      hist     <= (LEN - 1)'({hist, din});  // shift din in, keep the newest LEN-1 bits
      if (seen != CW'(LEN)) seen <= seen + 1'b1;
    end
  end
endmodule
