// Reference solution (bank validation only; never shown to the user).
// Two-flop synchronizer, then a counter that only runs while the synchronized input differs from the output.
module debounce #(
  parameter int STABLE_CYCLES = 4
) (
  input  logic clk,
  input  logic rst_n,
  input  logic btn_in,
  output logic btn_out
);
  localparam int CW = $clog2(STABLE_CYCLES + 1);

  logic          s1, s2;
  logic [CW-1:0] cnt;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      s1      <= 1'b0;
      s2      <= 1'b0;
      cnt     <= '0;
      btn_out <= 1'b0;
    end else begin
      s1 <= btn_in;
      s2 <= s1;
      if (s2 == btn_out) begin
        cnt <= '0;
      end else if (cnt == CW'(STABLE_CYCLES - 1)) begin
        btn_out <= s2;
        cnt     <= '0;
      end else begin
        cnt <= cnt + 1'b1;
      end
    end
  end
endmodule
