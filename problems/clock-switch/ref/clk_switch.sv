// Reference solution (bank validation only; never shown to the user).
// Each clock is gated by an enable that changes only on that clock's falling edge, so a gated
// clock never starts or stops in the middle of a high phase. Each enable waits for the other one to
// be off (break before make), so the two gated clocks are never on together. The clocks are
// related and sel comes from the clk0 domain, so no synchronizer is needed: en1 changes on a rising
// edge of clk0, half a period before the clk0 side samples it, and en0 changes on a falling edge of
// clk0, which is never an edge of clk1.
module clk_switch (
  input  logic clk0,
  input  logic clk1,
  input  logic rst_n,
  input  logic sel,
  output logic clk_out
);
  logic en0, en1;

  always_ff @(negedge clk0 or negedge rst_n) begin
    if (!rst_n) en0 <= 1'b0;
    else        en0 <= ~sel & ~en1;
  end

  always_ff @(negedge clk1 or negedge rst_n) begin
    if (!rst_n) en1 <= 1'b0;
    else        en1 <= sel & ~en0;
  end

  assign clk_out = (clk0 & en0) | (clk1 & en1);
endmodule
