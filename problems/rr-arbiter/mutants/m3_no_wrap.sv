// Mutant (bank validation): the priority does not wrap from N-1 back to 0.
module rr_arbiter #(
  parameter int N = 4
) (
  input  logic         clk,
  input  logic         rst_n,
  input  logic [N-1:0] req,
  output logic [N-1:0] grant
);
  localparam int PW = (N > 1) ? $clog2(N) : 1;

  logic [PW-1:0] prio;  // index with the highest priority

  // Walk the requesters from the lowest priority up; the last match (the highest priority) wins.
  always_comb begin
    grant = '0;
    for (int k = N - 1; k >= 0; k--) begin
      int idx;
      idx = (int'(prio) + k) % N;
      if (req[idx]) grant = N'(1) << idx;
    end
  end

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) prio <= '0;
    else
      for (int i = 0; i < N; i++)
        if (grant[i]) prio <= (i == N - 1) ? PW'(N - 1) : PW'(i + 1);
  end
endmodule
