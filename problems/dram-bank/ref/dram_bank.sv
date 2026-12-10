// Reference solution (bank validation only; never shown to the user).
// One saturating down-counter per timing limit. A command loads its counter with T - 1 at its
// edge, so the counter reads 0 in the cycle before edge n + T, which is when the next command
// becomes legal. The _ok outputs are decoded from registered state only.
module dram_bank #(
  parameter int ROW_W = 4,
  parameter int T_RCD = 3,
  parameter int T_RP  = 3,
  parameter int T_RAS = 8,
  parameter int T_WR  = 4,
  parameter int T_RTP = 2
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             cmd_valid,
  input  logic [1:0]       cmd,      // 0 ACT, 1 RD, 2 WR, 3 PRE
  input  logic [ROW_W-1:0] cmd_row,  // used by ACT only
  output logic             is_open,
  output logic [ROW_W-1:0] open_row,
  output logic             act_ok,
  output logic             rd_ok,
  output logic             wr_ok,
  output logic             pre_ok
);
  localparam logic [1:0] ACT = 2'd0, RD = 2'd1, WR = 2'd2, PRE = 2'd3;

  function automatic int max2(int a, int b);
    return (a > b) ? a : b;
  endfunction

  // Every counter holds at most T_MAX - 1; one shared width keeps the code short.
  localparam int T_MAX = max2(max2(max2(T_RCD, T_RP), max2(T_RAS, T_WR)), T_RTP);
  localparam int CW    = (T_MAX > 1) ? $clog2(T_MAX) : 1;

  logic [CW-1:0] rcd_cnt, rp_cnt, ras_cnt, wr_cnt, rtp_cnt;

  wire do_act = cmd_valid && (cmd == ACT);
  wire do_rd  = cmd_valid && (cmd == RD);
  wire do_wr  = cmd_valid && (cmd == WR);
  wire do_pre = cmd_valid && (cmd == PRE);

  // Next value of one limit counter: reload on its command, else count down to 0 and stay.
  function automatic logic [CW-1:0] next_cnt(logic [CW-1:0] cnt, logic load, int t);
    if (load)          return CW'(t - 1);
    else if (cnt != 0) return cnt - 1'b1;
    else               return cnt;
  endfunction

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      is_open  <= 1'b0;
      open_row <= '0;
      rcd_cnt  <= '0;
      rp_cnt   <= '0;
      ras_cnt  <= '0;
      wr_cnt   <= '0;
      rtp_cnt  <= '0;
    end else begin
      if (do_act) begin
        is_open  <= 1'b1;
        open_row <= cmd_row;
      end else if (do_pre) begin
        is_open  <= 1'b0;
      end
      rcd_cnt <= next_cnt(rcd_cnt, do_act, T_RCD);
      ras_cnt <= next_cnt(ras_cnt, do_act, T_RAS);
      rp_cnt  <= next_cnt(rp_cnt,  do_pre, T_RP);
      rtp_cnt <= next_cnt(rtp_cnt, do_rd,  T_RTP);
      wr_cnt  <= next_cnt(wr_cnt,  do_wr,  T_WR);
    end
  end

  // A PRE is legal only after every limit has passed, so the RD and WR counters are already 0
  // when the next ACT comes; they need no clearing there.
  assign act_ok = !is_open && (rp_cnt == '0);
  assign rd_ok  = is_open && (rcd_cnt == '0);
  assign wr_ok  = rd_ok;
  assign pre_ok = is_open && (ras_cnt == '0) && (rtp_cnt == '0) && (wr_cnt == '0);
endmodule
