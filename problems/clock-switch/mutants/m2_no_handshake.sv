// Mutant (bank validation): neither side waits for the other to turn off, so both clocks overlap.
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
    else        en0 <= ~sel;
  end

  always_ff @(negedge clk1 or negedge rst_n) begin
    if (!rst_n) en1 <= 1'b0;
    else        en1 <= sel;
  end

  assign clk_out = (clk0 & en0) | (clk1 & en1);
endmodule
