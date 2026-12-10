// Mutant (bank validation): out_valid is set when a word is accepted but never cleared, so the
// last word keeps going out on the link, once per cycle.
module credit_tx #(
  parameter int WIDTH   = 8,
  parameter int CREDITS = 4
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             in_valid,
  output logic             in_ready,
  input  logic [WIDTH-1:0] in_data,
  output logic             out_valid,
  output logic [WIDTH-1:0] out_data,
  input  logic             credit_in
);
  localparam int CW = $clog2(CREDITS + 1);

  logic [CW-1:0] credits;
  logic          send;

  assign in_ready = (credits != '0);
  assign send     = in_valid && in_ready;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      credits   <= CW'(CREDITS);
      out_valid <= 1'b0;
    end else begin
      credits <= credits - CW'(send) + CW'(credit_in);
      if (send) out_valid <= 1'b1;  // BUG: no else; out_valid should be 0 in cycles with no word
    end
  end

  always_ff @(posedge clk) begin
    if (send) out_data <= in_data;
  end
endmodule
