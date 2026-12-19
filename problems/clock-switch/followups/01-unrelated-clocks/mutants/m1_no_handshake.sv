// Mutant (bank validation): neither side waits for the other to turn off, so the clocks overlap.
module clk_switch_async (
  input  logic clk0,
  input  logic clk1,
  input  logic rst_n,
  input  logic sel,
  output logic clk_out
);
  logic s0, en0, s1, en1;

  always_ff @(posedge clk0 or negedge rst_n) begin
    if (!rst_n) s0 <= 1'b0;
    else        s0 <= ~sel;
  end

  always_ff @(negedge clk0 or negedge rst_n) begin
    if (!rst_n) en0 <= 1'b0;
    else        en0 <= s0;
  end

  always_ff @(posedge clk1 or negedge rst_n) begin
    if (!rst_n) s1 <= 1'b0;
    else        s1 <= sel;
  end

  always_ff @(negedge clk1 or negedge rst_n) begin
    if (!rst_n) en1 <= 1'b0;
    else        en1 <= s1;
  end

  assign clk_out = (clk0 & en0) | (clk1 & en1);
endmodule
