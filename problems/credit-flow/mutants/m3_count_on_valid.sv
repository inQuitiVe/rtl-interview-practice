// Mutant (bank validation): the count goes down whenever in_valid is 1, not only when a word is
// accepted. With a word waiting at a count of 0 it wraps to its maximum, and the sender overflows
// the receiver.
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
      credits   <= credits - CW'(in_valid) + CW'(credit_in);  // BUG: should use send
      out_valid <= send;
    end
  end

  always_ff @(posedge clk) begin
    if (send) out_data <= in_data;
  end
endmodule
