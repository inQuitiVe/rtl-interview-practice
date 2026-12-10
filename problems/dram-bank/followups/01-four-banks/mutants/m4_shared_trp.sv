// Mutant (bank validation): T_RP is tracked once for the whole rank, so a PRE to one bank also holds
// back an ACT to every other bank.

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

module dram_rank #(
  parameter int ROW_W = 4,
  parameter int T_RCD = 3,
  parameter int T_RP  = 3,
  parameter int T_RAS = 8,
  parameter int T_WR  = 4,
  parameter int T_RTP = 2,
  parameter int T_RRD = 2,
  parameter int T_FAW = 10
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             cmd_valid,
  input  logic [1:0]       cmd,
  input  logic [1:0]       cmd_bank,
  input  logic [ROW_W-1:0] cmd_row,
  output logic [3:0]       is_open,
  output logic [ROW_W-1:0] open_row [0:3],
  output logic [3:0]       act_ok,
  output logic [3:0]       rd_ok,
  output logic [3:0]       wr_ok,
  output logic [3:0]       pre_ok
);
  localparam int T_MAX = (T_RRD > T_FAW) ? ((T_RRD > T_RP) ? T_RRD : T_RP) : ((T_FAW > T_RP) ? T_FAW : T_RP);
  localparam int CW    = (T_MAX > 1) ? $clog2(T_MAX) : 1;

  logic [3:0] bank_act_ok;

  for (genvar b = 0; b < 4; b++) begin : g_bank
    dram_bank #(
      .ROW_W(ROW_W), .T_RCD(T_RCD), .T_RP(T_RP), .T_RAS(T_RAS), .T_WR(T_WR), .T_RTP(T_RTP)
    ) u_bank (
      .clk      (clk),
      .rst_n    (rst_n),
      .cmd_valid(cmd_valid && (cmd_bank == 2'(b))),
      .cmd      (cmd),
      .cmd_row  (cmd_row),
      .is_open  (is_open[b]),
      .open_row (open_row[b]),
      .act_ok   (bank_act_ok[b]),
      .rd_ok    (rd_ok[b]),
      .wr_ok    (wr_ok[b]),
      .pre_ok   (pre_ok[b])
    );
  end

  wire do_act = cmd_valid && (cmd == 2'd0);

  // rrd_cnt: cycles left of T_RRD after the last ACT.
  // faw_cnt[k]: cycles left of T_FAW after the (k+1)-th most recent ACT; 0 once it no longer limits.
  logic [CW-1:0] rrd_cnt;
  logic [CW-1:0] rp_cnt;   // T_RP after the last PRE to any bank
  logic [CW-1:0] faw_cnt [0:3];

  function automatic logic [CW-1:0] dec(logic [CW-1:0] cnt);
    return (cnt != '0) ? cnt - 1'b1 : cnt;
  endfunction

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n)                          rp_cnt <= '0;
    else if (cmd_valid && cmd == 2'd3) rp_cnt <= CW'(T_RP - 1);
    else                                 rp_cnt <= dec(rp_cnt);
  end

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      rrd_cnt <= '0;
      for (int k = 0; k < 4; k++) faw_cnt[k] <= '0;
    end else if (do_act) begin
      rrd_cnt    <= CW'(T_RRD - 1);
      faw_cnt[0] <= CW'(T_FAW - 1);
      for (int k = 1; k < 4; k++) faw_cnt[k] <= dec(faw_cnt[k-1]);
    end else begin
      rrd_cnt <= dec(rrd_cnt);
      for (int k = 0; k < 4; k++) faw_cnt[k] <= dec(faw_cnt[k]);
    end
  end

  wire rank_act_ok = (rrd_cnt == '0) && (faw_cnt[3] == '0) && (rp_cnt == '0);
  assign act_ok = bank_act_ok & {4{rank_act_ok}};
endmodule
