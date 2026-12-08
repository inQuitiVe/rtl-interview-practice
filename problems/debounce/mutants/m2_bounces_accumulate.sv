// Mutant (bank validation): the counter is not cleared when the input bounces back, so bounces add up.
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
        // BUG: keeps the count instead of clearing it
      end else if (cnt == CW'(STABLE_CYCLES - 1)) begin
        btn_out <= s2;
        cnt     <= '0;
      end else begin
        cnt <= cnt + 1'b1;
      end
    end
  end
endmodule
