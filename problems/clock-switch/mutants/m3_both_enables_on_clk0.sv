// Mutant (bank validation): en1 is clocked by clk0, so it can change while clk1 is high.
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

  always_ff @(negedge clk0 or negedge rst_n) begin
    if (!rst_n) en1 <= 1'b0;
    else        en1 <= sel & ~en0;
  end

  assign clk_out = (clk0 & en0) | (clk1 & en1);
endmodule
