// Mutant (bank validation): the enables are latches that are open while their clock is high.
module clk_switch (
  input  logic clk0,
  input  logic clk1,
  input  logic rst_n,
  input  logic sel,
  output logic clk_out
);
  logic en0, en1;

  always_latch begin
    if (!rst_n)    en0 = 1'b0;
    else if (clk0) en0 = ~sel & ~en1;
  end

  always_latch begin
    if (!rst_n)    en1 = 1'b0;
    else if (clk1) en1 = sel & ~en0;
  end

  assign clk_out = (clk0 & en0) | (clk1 & en1);
endmodule
