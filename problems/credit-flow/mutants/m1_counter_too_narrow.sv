// Mutant (bank validation): the counter has $clog2(CREDITS) bits, so it cannot hold CREDITS.
// When CREDITS is a power of two the reset value wraps to 0 and the sender never sends.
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
  logic [$clog2(CREDITS)-1:0] credits;  // BUG: needs $clog2(CREDITS + 1) bits to hold CREDITS
  logic                       send;

  assign in_ready = (credits != '0);
  assign send     = in_valid && in_ready;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      credits   <= CREDITS;
      out_valid <= 1'b0;
    end else begin
      credits   <= credits - send + credit_in;
      out_valid <= send;
    end
  end

  always_ff @(posedge clk) begin
    if (send) out_data <= in_data;
  end
endmodule
