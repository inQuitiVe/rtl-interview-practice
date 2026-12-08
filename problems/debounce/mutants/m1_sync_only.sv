// Mutant (bank validation): synchronizes but does not debounce.
module debounce #(
  parameter int STABLE_CYCLES = 4
) (
  input  logic clk,
  input  logic rst_n,
  input  logic btn_in,
  output logic btn_out
);
  logic s1;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      s1      <= 1'b0;
      btn_out <= 1'b0;
    end else begin
      s1      <= btn_in;
      btn_out <= s1;
    end
  end
endmodule
