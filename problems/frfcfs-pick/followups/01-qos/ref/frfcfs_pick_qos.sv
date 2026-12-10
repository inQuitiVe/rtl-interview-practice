// Reference solution (bank validation only; never shown to the user).
// Same age matrix and bypass counts as frfcfs_pick, plus one stored class bit per entry. The pick
// first chooses the class (high if any high-priority entry is ready), then applies row hits first
// and age within that class. The starvation guard looks at the oldest entry of either class and
// overrides the class order.
module frfcfs_pick_qos #(
  parameter int DEPTH = 8,
  parameter int WIDTH = $clog2(DEPTH),
  parameter int CAP   = 4
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             alloc_valid,
  input  logic [WIDTH-1:0] alloc_idx,
  input  logic             alloc_prio,
  input  logic [DEPTH-1:0] ready,
  input  logic [DEPTH-1:0] row_hit,
  output logic             pick_valid,
  output logic [WIDTH-1:0] pick_idx,
  input  logic             issue
);
  localparam int            CW    = $clog2(CAP + 1);
  localparam logic [CW-1:0] CAP_C = CW'(CAP);

  logic [DEPTH-1:0]            valid;
  logic [DEPTH-1:0]            prio;    // 1 = high priority
  logic [DEPTH-1:0][DEPTH-1:0] older;   // older[i][j]: entry i is older than entry j
  logic [CW-1:0]               cnt [DEPTH];

  logic [DEPTH-1:0] cand_ready, cand_class, cand_hit, capped;
  logic [DEPTH-1:0] oldest_valid, oldest_class, oldest_hit;
  logic [DEPTH-1:0] sel;      // one-hot pick, or all zero when there is none
  logic [DEPTH-1:0] passed;   // valid entries older than the picked one, of either class

  // One-hot vector of the oldest member of s (all zero when s is empty).
  function automatic logic [DEPTH-1:0] oldest_of(input logic [DEPTH-1:0] s,
                                                 input logic [DEPTH-1:0][DEPTH-1:0] o);
    logic [DEPTH-1:0] r;
    for (int i = 0; i < DEPTH; i++) begin
      r[i] = s[i];
      for (int j = 0; j < DEPTH; j++)
        if (s[j] && o[j][i]) r[i] = 1'b0;
    end
    return r;
  endfunction

  always_comb begin
    cand_ready = valid & ready;
    cand_class = (|(cand_ready & prio)) ? (cand_ready & prio) : cand_ready;
    cand_hit   = cand_class & row_hit;
    for (int i = 0; i < DEPTH; i++) capped[i] = (cnt[i] == CAP_C);

    oldest_valid = oldest_of(valid, older);
    oldest_class = oldest_of(cand_class, older);
    oldest_hit   = oldest_of(cand_hit, older);

    if (|(oldest_valid & capped)) sel = oldest_valid & ready;   // starvation guard, any class
    else if (|cand_hit)           sel = oldest_hit;
    else                          sel = oldest_class;

    pick_valid = |sel;
    pick_idx   = '0;
    for (int i = 0; i < DEPTH; i++)
      if (sel[i]) pick_idx = pick_idx | WIDTH'(i);

    for (int i = 0; i < DEPTH; i++) passed[i] = valid[i] && |(older[i] & sel);
  end

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      valid <= '0;
      prio  <= '0;
      older <= '0;
      for (int i = 0; i < DEPTH; i++) cnt[i] <= '0;
    end else begin
      if (issue) begin
        valid <= valid & ~sel;
        for (int i = 0; i < DEPTH; i++)
          if (passed[i] && cnt[i] != CAP_C) cnt[i] <= cnt[i] + CW'(1);
      end
      if (alloc_valid) begin
        valid[alloc_idx] <= 1'b1;
        prio[alloc_idx]  <= alloc_prio;
        cnt[alloc_idx]   <= '0;
        older[alloc_idx] <= '0;
        for (int j = 0; j < DEPTH; j++)
          if (j != int'(alloc_idx)) older[j][alloc_idx] <= 1'b1;
      end
    end
  end
endmodule
