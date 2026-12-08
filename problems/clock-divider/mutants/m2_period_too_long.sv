// Mutant (bank validation): the counter has N+1 states, so the period is one cycle too long.
module clk_div #(
  parameter int N = 3
) (
  input  logic clk,
  input  logic rst_n,
  output logic clk_out
);
  localparam int  CW  = $clog2(N + 1);
  localparam bit  ODD = (N % 2) == 1;

  logic [CW-1:0] cnt;
  logic          q_pos, q_neg;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      cnt   <= '0;
      q_pos <= 1'b0;
    end else begin
      cnt   <= (cnt == CW'(N)) ? '0 : cnt + 1'b1;
      q_pos <= (cnt < CW'(N / 2));
    end
  end

  always_ff @(negedge clk or negedge rst_n) begin
    if (!rst_n) q_neg <= 1'b0;
    else        q_neg <= q_pos;
  end

  assign clk_out = ODD ? (q_pos | q_neg) : q_pos;
endmodule
