// Mutant (bank validation): a new round starts with no one served, not with its first winner.
module rr_arbiter_fair #(
  parameter int N = 4
) (
  input  logic         clk,
  input  logic         rst_n,
  input  logic [N-1:0] req,
  output logic [N-1:0] grant
);
  localparam int PW = (N > 1) ? $clog2(N) : 1;

  logic [PW-1:0] prio;     // index with the highest priority
  logic [N-1:0]  served;   // granted in the current round
  logic [N-1:0]  pending;  // asking and not yet served this round
  logic [N-1:0]  pool;     // the requesters the round-robin search runs over

  assign pending = req & ~served;
  assign pool    = (pending != '0) ? pending : req;

  // Walk the pool from the lowest priority up; the last match (the highest priority) wins.
  always_comb begin
    grant = '0;
    for (int k = N - 1; k >= 0; k--) begin
      int idx;
      idx = (int'(prio) + k) % N;
      if (pool[idx]) grant = N'(1) << idx;
    end
  end

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      prio   <= '0;
      served <= '0;
    end else if (grant != '0) begin
      served <= (pending != '0) ? (served | grant) : '0;  // no one pending: a new round starts
      for (int i = 0; i < N; i++)
        if (grant[i]) prio <= (i == N - 1) ? '0 : PW'(i + 1);
    end
  end
endmodule
