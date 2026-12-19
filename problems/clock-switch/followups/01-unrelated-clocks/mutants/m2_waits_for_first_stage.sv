// Mutant (bank validation): each side waits only for the other side's first flip-flop, which drops
// half a clock before that side's enable does.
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
    else        s0 <= ~sel & ~s1;
  end

  always_ff @(negedge clk0 or negedge rst_n) begin
    if (!rst_n) en0 <= 1'b0;
    else        en0 <= s0;
  end

  always_ff @(posedge clk1 or negedge rst_n) begin
    if (!rst_n) s1 <= 1'b0;
    else        s1 <= sel & ~s0;
  end

  always_ff @(negedge clk1 or negedge rst_n) begin
    if (!rst_n) en1 <= 1'b0;
    else        en1 <= s1;
  end

  assign clk_out = (clk0 & en0) | (clk1 & en1);
endmodule
