// Hidden testbench for dram_bank.
// Every test runs on three parameter sets, reported with a suffix:
//   _default  ROW_W 4, T_RCD 3, T_RP 3, T_RAS 8,  T_WR 4, T_RTP 2  (the interface defaults)
//   _short    ROW_W 3, T_RCD 1, T_RP 2, T_RAS 5,  T_WR 1, T_RTP 1  (limits of one cycle)
//   _long     ROW_W 6, T_RCD 6, T_RP 7, T_RAS 20, T_WR 9, T_RTP 5  (counters need 5 bits)
// Each set has its own dram_bank in module tb, driven and checked by its own bank_checker. The
// checker takes the set through its ports, so its test code is compiled only once.
// Inputs are driven on the falling edge. In every cycle, after the inputs have settled, all six
// outputs are checked against a model that keeps the edge of the last ACT, PRE, RD and WR.
// Only legal commands are issued. cmd and cmd_row carry random values whenever they are ignored.
module bank_checker (
  input  int          ROWW,   // parameter set under test
  input  int          RCD,
  input  int          RP,
  input  int          RAS,
  input  int          TWR,
  input  int          RTP,
  input  string       TAG,
  input  logic [31:0] SEED,
  output logic        clk,
  output logic        rst_n,
  output logic        cmd_valid,
  output logic [1:0]  cmd,
  output logic [7:0]  cmd_row,
  input  logic        is_open,
  input  logic [7:0]  open_row,
  input  logic        act_ok,
  input  logic        rd_ok,
  input  logic        wr_ok,
  input  logic        pre_ok,
  output logic        finished
);
  localparam int C_ACT = 0, C_RD = 1, C_WR = 2, C_PRE = 3;
  localparam int NEVER = -1000000;  // edge of a command that has not happened

  int cycle = 0;
  int NROWS;

  initial clk = 1'b0;
  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  // Model: number of the last rising edge, bank state, and the edge of the last of each command.
  // t_rd and t_wr only count commands since the last ACT.
  int  now = 0;
  bit  m_open;
  int  m_row;
  int  t_act, t_pre, t_rd, t_wr;

  string       cur;
  string       order [$];
  string       first_fail [string];
  logic [31:0] rng;

  function automatic int rnd(int n);
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return int'((rng >> 4) % 32'(n));
  endfunction

  function automatic int max2(int a, int b);
    return (a > b) ? a : b;
  endfunction

  function automatic int rowv(int k);
    return k % NROWS;
  endfunction

  function automatic void model_reset();
    m_open = 1'b0;
    m_row  = 0;
    t_act  = NEVER;
    t_pre  = NEVER;
    t_rd   = NEVER;
    t_wr   = NEVER;
  endfunction

  // Would command c be legal at the next rising edge (edge now + 1)?
  function automatic bit legal(int c);
    int e;
    e = now + 1;
    case (c)
      C_ACT:      return !m_open && e >= t_pre + RP;
      C_RD, C_WR: return m_open && e >= t_act + RCD;
      default:    return m_open && e >= t_act + RAS && e >= t_rd + RTP && e >= t_wr + TWR;
    endcase
  endfunction

  function automatic void apply(int c, int row);
    case (c)
      C_ACT: begin
        m_open = 1'b1;
        m_row  = row;
        t_act  = now;
        t_rd   = NEVER;
        t_wr   = NEVER;
      end
      C_RD:  t_rd = now;
      C_WR:  t_wr = now;
      default: begin
        m_open = 1'b0;
        t_pre  = now;
      end
    endcase
  endfunction

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  function automatic void cmp(string name, logic got, bit exp);
    if (got !== exp) flag($sformatf("%s:%0b", name, exp), $sformatf("%s:%0b", name, got));
  endfunction

  function automatic void check();
    cmp("is_open", is_open, m_open);
    if (m_open && open_row !== 8'(m_row))
      flag($sformatf("open_row:0x%0h", m_row), $sformatf("open_row:0x%0h", open_row));
    cmp("act_ok", act_ok, legal(C_ACT));
    cmp("rd_ok",  rd_ok,  legal(C_RD));
    cmp("wr_ok",  wr_ok,  legal(C_WR));
    cmp("pre_ok", pre_ok, legal(C_PRE));
  endfunction

  // Every output is checked once per cycle, after the inputs driven at the falling edge have
  // settled. The check lives in this one process so that the tasks below stay small.
  bit checking = 1'b0;
  always @(negedge clk) begin
    #1;
    if (checking) check();
  end

  // One clock cycle: drive the inputs after the falling edge, then let the rising edge take the
  // command (v = 1) or nothing (v = 0).
  task automatic step(bit v, int c, int row);
    if (v && !legal(c)) $fatal(1, "tb bug: command %0d is not legal at edge %0d", c, now + 1);
    @(negedge clk);
    cmd_valid = v;
    cmd       = v ? 2'(c) : 2'(rnd(4));
    cmd_row   = (v && c == C_ACT) ? 8'(row) : 8'(rnd(NROWS));
    @(posedge clk);
    now++;
    if (v) apply(c, row);
  endtask

  task automatic idle(int n);
    repeat (n) step(1'b0, 0, 0);
  endtask

  // Wait until c is legal, then `extra` cycles more, then issue it.
  task automatic issue(int c, int row = 0, int extra = 0);
    bit ready, go;
    int left, waited;
    ready  = 1'b0;
    go     = 1'b0;
    left   = extra;
    waited = 0;
    while (!go) begin
      if (!ready) ready = legal(c);
      go = ready && (left == 0);
      if (ready && !go) left--;
      if (!ready) waited++;
      if (waited > 500) $fatal(1, "tb bug: command %0d never becomes legal", c);
      step(go, c, row);
    end
  endtask

  // Issue c exactly at rising edge e.
  task automatic issue_at(int c, int row, int e);
    bit go;
    if (e <= now) $fatal(1, "tb bug: edge %0d is in the past", e);
    go = 1'b0;
    while (!go) begin
      go = (now + 1 >= e);
      step(go, c, row);
    end
  endtask

  // Hold reset for two rising edges and release it just after the second one.
  task automatic do_reset();
    @(negedge clk);
    checking  = 1'b0;
    rst_n     = 1'b0;
    cmd_valid = 1'b0;
    repeat (2) @(posedge clk);
    #1;
    rst_n = 1'b1;
    model_reset();
    checking = 1'b1;
  endtask

  task automatic begin_test(string name);
    cur = {name, "_", TAG};
    order.push_back(cur);
    do_reset();
  endtask

  // Random legal commands with idle gaps, the way a controller uses a bank: open a row, issue a
  // random run of RD and WR, then decide to close it and issue PRE once it is legal.
  // p_issue: percent of cycles that issue a command when one is wanted and legal.
  // p_close: percent chance per cycle, while the bank is open, of deciding to close it.
  // p_rd: percent of column commands that are RD (the rest are WR).
  task automatic random_phase(int cycles, int p_issue, int p_close, int p_rd);
    bit closing;
    int c;
    closing = 1'b0;
    for (int i = 0; i < cycles; i++) begin
      if (m_open && !closing && rnd(100) < p_close) closing = 1'b1;
      c = -1;
      if (rnd(100) < p_issue) begin
        if (!m_open)          c = legal(C_ACT) ? C_ACT : -1;
        else if (closing)     c = legal(C_PRE) ? C_PRE : -1;
        else if (legal(C_RD)) c = (rnd(100) < p_rd) ? C_RD : C_WR;
      end
      if (c == C_PRE) closing = 1'b0;
      step(c >= 0, (c >= 0) ? c : 0, rnd(NROWS));
    end
  endtask

  initial begin
    finished  = 1'b0;
    rst_n     = 1'b0;
    cmd_valid = 1'b0;
    cmd       = '0;
    cmd_row   = '0;
    #1;  // let the parameter-set inputs settle
    NROWS = 1 << ROWW;
    rng   = SEED;
    model_reset();

    begin_test("reset_state");
    idle(3);
    issue(C_ACT, rowv(5));
    idle(1);
    do_reset();                    // reset while open, with T_RCD and T_RAS still running
    idle(2);
    issue(C_ACT, rowv(6));
    issue(C_RD);
    issue(C_PRE);
    do_reset();                    // reset right after a PRE: T_RP must not survive it
    idle(1);
    issue(C_ACT, rowv(7));
    issue(C_WR);
    issue(C_PRE);
    idle(2);

    begin_test("act_then_rd_waits_trcd");
    issue(C_ACT, rowv(3));
    issue(C_RD);
    idle(1);
    issue(C_PRE);
    issue(C_ACT, rowv(8));
    issue(C_WR);
    issue(C_PRE);
    issue(C_ACT, rowv(1));
    issue(C_RD);
    issue(C_WR);
    issue(C_RD);
    issue(C_PRE);
    idle(1);

    begin_test("pre_waits_tras");
    issue(C_ACT, rowv(6));
    issue(C_PRE);                  // no column command: only T_RAS
    issue(C_ACT, rowv(7));
    issue(C_RD);
    issue(C_PRE);                  // early RD: T_RAS still decides
    issue(C_ACT, rowv(9));
    issue(C_WR);
    issue(C_PRE);                  // early WR: T_RAS still decides
    issue(C_ACT, rowv(2));
    issue(C_RD);
    issue(C_WR);
    issue(C_PRE);
    idle(1);

    begin_test("pre_waits_trtp_after_rd");
    issue(C_ACT, rowv(5));
    issue_at(C_RD, 0, t_act + max2(RAS - 1, RCD));   // RD just before T_RAS has passed
    issue(C_PRE);
    issue(C_ACT, rowv(6));
    issue_at(C_RD, 0, t_act + RAS);                  // RD at the edge where PRE became legal
    issue(C_PRE);
    issue(C_ACT, rowv(7));
    issue_at(C_RD, 0, t_act + RAS + 6);              // RD long after T_RAS
    issue(C_PRE);
    idle(1);

    begin_test("pre_waits_twr_after_wr");
    issue(C_ACT, rowv(9));
    issue_at(C_WR, 0, t_act + max2(RAS - 1, RCD));   // WR just before T_RAS has passed
    issue(C_PRE);
    issue(C_ACT, rowv(10));
    issue_at(C_WR, 0, t_act + RAS);                  // WR at the edge where PRE became legal
    issue(C_PRE);
    issue(C_ACT, rowv(11));
    issue_at(C_WR, 0, t_act + max2(RAS - 2, RCD));
    issue(C_WR);                                     // a second WR at the next edge decides
    issue(C_PRE);
    issue(C_ACT, rowv(3));
    for (int k = 0; k < 6; k++) issue(C_WR);         // a burst of WRs: the last one decides
    issue(C_PRE);
    issue(C_ACT, rowv(12));
    issue_at(C_WR, 0, t_act + max2(RAS - 1, RCD));
    issue(C_RD);                                     // a later RD, but the WR still decides
    issue(C_PRE);
    idle(1);

    begin_test("act_waits_trp");
    issue(C_ACT, rowv(1));
    issue(C_PRE);
    issue(C_ACT, rowv(2));
    issue(C_RD);
    issue(C_PRE);
    issue(C_ACT, rowv(2));         // the same row again
    issue(C_PRE, 0, 3);            // PRE later than needed
    issue(C_ACT, rowv(3));
    issue(C_WR);
    issue(C_PRE);
    issue(C_ACT, rowv(4), 1);      // ACT one cycle later than needed
    issue(C_PRE);
    idle(RP + 2);

    begin_test("repeated_reads_restart_trtp");
    issue(C_ACT, rowv(13));
    issue(C_RD);
    issue_at(C_RD, 0, t_act + max2(RAS - 2, RCD + 1));
    for (int k = 0; k < 4; k++) issue(C_RD);         // back-to-back RDs across the T_RAS point
    issue(C_PRE);
    issue(C_ACT, rowv(14));
    for (int k = 0; k < 3; k++) begin
      while (!legal(C_PRE)) idle(1);
      issue(C_RD);                                   // a RD just as PRE became legal
    end
    issue(C_PRE);
    issue(C_ACT, rowv(15));
    issue(C_RD);
    for (int k = 0; k < 6; k++) issue_at(C_RD, 0, t_rd + max2(RTP - 1, 1));
    issue(C_PRE);
    idle(1);

    begin_test("row_hit_reads");
    issue(C_ACT, rowv(5));
    for (int k = 0; k < 8; k++) issue((k % 3 == 1) ? C_WR : C_RD);
    idle(2);
    for (int k = 0; k < 6; k++) issue((k % 2 == 1) ? C_RD : C_WR, 0, k % 3);
    issue(C_PRE);
    issue(C_ACT, NROWS - 1);
    for (int k = 0; k < 5; k++) issue(C_WR);
    issue(C_RD);
    issue(C_PRE, 0, 2);
    issue(C_ACT, 0);
    for (int k = 0; k < 4; k++) issue(C_RD, 0, 1);
    issue(C_PRE);
    issue(C_ACT, rowv(10));
    for (int k = 0; k < 4; k++) issue((k % 2 == 1) ? C_RD : C_WR);
    issue(C_PRE);
    idle(1);

    begin_test("late_commands_any_time");
    issue(C_ACT, rowv(10), 4);
    issue(C_RD, 0, 5);
    issue(C_WR, 0, RAS + 3);
    issue(C_PRE, 0, TWR + 6);
    issue(C_ACT, rowv(11), 10);
    idle(70);                      // every limit is long over
    issue(C_RD);
    issue(C_PRE);
    idle(100);
    issue(C_ACT, rowv(12));
    issue(C_WR, 0, 2);
    issue(C_PRE, 0, 1);
    issue(C_ACT, rowv(13), 2);
    issue(C_WR, 0, 40);
    issue(C_RD, 0, 3);
    issue(C_PRE, 0, 1);
    idle(3);

    begin_test("random_legal_commands");
    random_phase(500, 100, 15, 50);
    random_phase(500, 60, 4, 70);
    random_phase(500, 30, 30, 50);
    random_phase(500, 100, 40, 85);

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  // One dram_bank per parameter set, each driven and checked by its own bank_checker.
  logic       f_default, f_short, f_long;
  logic       clk_d, rst_d, v_d, open_d, act_d, rd_d, wr_d, pre_d;
  logic       clk_s, rst_s, v_s, open_s, act_s, rd_s, wr_s, pre_s;
  logic       clk_l, rst_l, v_l, open_l, act_l, rd_l, wr_l, pre_l;
  logic [1:0] cmd_d, cmd_s, cmd_l;
  logic [7:0] row_d, row_s, row_l;
  logic [7:0] orow_d, orow_s, orow_l;

  assign orow_d[7:4] = '0;
  assign orow_s[7:3] = '0;
  assign orow_l[7:6] = '0;

  dram_bank #(.ROW_W(4), .T_RCD(3), .T_RP(3), .T_RAS(8), .T_WR(4), .T_RTP(2)) dut_default (
    .clk(clk_d), .rst_n(rst_d), .cmd_valid(v_d), .cmd(cmd_d), .cmd_row(row_d[3:0]),
    .is_open(open_d), .open_row(orow_d[3:0]), .act_ok(act_d), .rd_ok(rd_d), .wr_ok(wr_d), .pre_ok(pre_d)
  );
  bank_checker c_default (
    .ROWW(4), .RCD(3), .RP(3), .RAS(8), .TWR(4), .RTP(2), .TAG("default"), .SEED(32'h1357_9bdf),
    .clk(clk_d), .rst_n(rst_d), .cmd_valid(v_d), .cmd(cmd_d), .cmd_row(row_d),
    .is_open(open_d), .open_row(orow_d), .act_ok(act_d), .rd_ok(rd_d), .wr_ok(wr_d), .pre_ok(pre_d),
    .finished(f_default)
  );

  dram_bank #(.ROW_W(3), .T_RCD(1), .T_RP(2), .T_RAS(5), .T_WR(1), .T_RTP(1)) dut_short (
    .clk(clk_s), .rst_n(rst_s), .cmd_valid(v_s), .cmd(cmd_s), .cmd_row(row_s[2:0]),
    .is_open(open_s), .open_row(orow_s[2:0]), .act_ok(act_s), .rd_ok(rd_s), .wr_ok(wr_s), .pre_ok(pre_s)
  );
  bank_checker c_short (
    .ROWW(3), .RCD(1), .RP(2), .RAS(5), .TWR(1), .RTP(1), .TAG("short"), .SEED(32'h2468_ace1),
    .clk(clk_s), .rst_n(rst_s), .cmd_valid(v_s), .cmd(cmd_s), .cmd_row(row_s),
    .is_open(open_s), .open_row(orow_s), .act_ok(act_s), .rd_ok(rd_s), .wr_ok(wr_s), .pre_ok(pre_s),
    .finished(f_short)
  );

  dram_bank #(.ROW_W(6), .T_RCD(6), .T_RP(7), .T_RAS(20), .T_WR(9), .T_RTP(5)) dut_long (
    .clk(clk_l), .rst_n(rst_l), .cmd_valid(v_l), .cmd(cmd_l), .cmd_row(row_l[5:0]),
    .is_open(open_l), .open_row(orow_l[5:0]), .act_ok(act_l), .rd_ok(rd_l), .wr_ok(wr_l), .pre_ok(pre_l)
  );
  bank_checker c_long (
    .ROWW(6), .RCD(6), .RP(7), .RAS(20), .TWR(9), .RTP(5), .TAG("long"), .SEED(32'h0bad_cafe),
    .clk(clk_l), .rst_n(rst_l), .cmd_valid(v_l), .cmd(cmd_l), .cmd_row(row_l),
    .is_open(open_l), .open_row(orow_l), .act_ok(act_l), .rd_ok(rd_l), .wr_ok(wr_l), .pre_ok(pre_l),
    .finished(f_long)
  );

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f_default === 1'b1 && f_short === 1'b1 && f_long === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
