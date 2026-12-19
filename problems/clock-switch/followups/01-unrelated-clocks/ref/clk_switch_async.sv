// Reference solution (bank validation only; never shown to the user).
// As in clk_switch, each enable changes only on the falling edge of its own clock and requires the
// other enable to be off. Here sel and the other side's enable are unrelated to the receiving
// clock, so each side brings "sel wants me and the other side is off" in through a rising-edge
// flip-flop before the falling-edge enable flip-flop: two flip-flops of the receiving domain.
// sel holds still during a switch, so once the old side is off it stays off.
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
    else        s0 <= ~sel & ~en1;
  end

  always_ff @(negedge clk0 or negedge rst_n) begin
    if (!rst_n) en0 <= 1'b0;
    else        en0 <= s0;
  end

  always_ff @(posedge clk1 or negedge rst_n) begin
    if (!rst_n) s1 <= 1'b0;
    else        s1 <= sel & ~en0;
  end

  always_ff @(negedge clk1 or negedge rst_n) begin
    if (!rst_n) en1 <= 1'b0;
    else        en1 <= s1;
  end

  assign clk_out = (clk0 & en0) | (clk1 & en1);
endmodule
