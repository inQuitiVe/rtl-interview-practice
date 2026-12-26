// Hidden testbench for dram_rank.
// Parameters: ROW_W 4, T_RCD 2, T_RP 2, T_RAS 4, T_WR 3, T_RTP 2, T_RRD 2, T_FAW 10. The bank timings
// are short so that a bank can be closed and opened again within T_FAW, which lets T_FAW be the
// limit that decides (with the default bank timings, T_RAS + T_RP = 11 > T_FAW and it never would).
// Inputs are driven on the falling edge. In every cycle, after the inputs have settled, every output
// of every bank is checked against a model that keeps, per bank, the edge of the last ACT, PRE, RD
// and WR, and for the rank the edges of the four most recent ACTs. Only legal commands are issued;
// cmd, cmd_bank and cmd_row carry random values whenever they are ignored.
module tb;
  localparam int ROWW = 4;
  localparam int RCD  = 2;
  localparam int RP   = 2;
  localparam int RAS  = 4;
  localparam int TWR  = 3;
  localparam int RTP  = 2;
  localparam int RRD  = 2;
  localparam int FAW  = 10;
  localparam int C_ACT = 0, C_RD = 1, C_WR = 2, C_PRE = 3;
  localparam int NEVER = -1000000;  // edge of a command that has not happened
  localparam int NROWS = 1 << ROWW;

  logic            clk = 1'b0;
  logic            rst_n = 1'b0;
  logic            cmd_valid = 1'b0;
  logic [1:0]      cmd = '0;
  logic [1:0]      cmd_bank = '0;
  logic [ROWW-1:0] cmd_row = '0;
  logic [3:0]      is_open;
  logic [ROWW-1:0] open_row [0:3];
  logic [3:0]      act_ok, rd_ok, wr_ok, pre_ok;
  int              cycle = 0;

  dram_rank #(
    .ROW_W(ROWW), .T_RCD(RCD), .T_RP(RP), .T_RAS(RAS), .T_WR(TWR), .T_RTP(RTP), .T_RRD(RRD), .T_FAW(FAW)
  ) dut (
    .clk(clk), .rst_n(rst_n), .cmd_valid(cmd_valid), .cmd(cmd), .cmd_bank(cmd_bank), .cmd_row(cmd_row),
    .is_open(is_open), .open_row(open_row),
    .act_ok(act_ok), .rd_ok(rd_ok), .wr_ok(wr_ok), .pre_ok(pre_ok)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  // Model. now: number of the last rising edge. Per bank: state, row, and the edge of the last ACT,
  // PRE, RD and WR (RD and WR only since the last ACT). acts[0..3]: edges of the four most recent
  // ACTs to any bank, most recent first.
  int now = 0;
  bit m_open [4];
  int m_row [4];
  int t_act [4];
  int t_pre [4];
  int t_rd [4];
  int t_wr [4];
  int acts [4];

  string       cur;
  string       order [$];
  string       first_fail [string];
  logic [31:0] rng = 32'h5eed_d4a3;

  function automatic int rnd(int n);
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return int'((rng >> 4) % 32'(n));
  endfunction

  function automatic void model_reset();
    for (int b = 0; b < 4; b++) begin
      m_open[b] = 1'b0;
      m_row[b]  = 0;
      t_act[b]  = NEVER;
      t_pre[b]  = NEVER;
      t_rd[b]   = NEVER;
      t_wr[b]   = NEVER;
      acts[b]   = NEVER;
    end
  endfunction

  // Would command c to bank b be legal at the next rising edge (edge now + 1)?
  function automatic bit legal(int b, int c);
    int e;
    e = now + 1;
    case (c)
      C_ACT:      return !m_open[b] && e >= t_pre[b] + RP && e >= acts[0] + RRD && e >= acts[3] + FAW;
      C_RD, C_WR: return m_open[b] && e >= t_act[b] + RCD;
      default:    return m_open[b] && e >= t_act[b] + RAS && e >= t_rd[b] + RTP && e >= t_wr[b] + TWR;
    endcase
  endfunction

  function automatic void apply(int b, int c, int row);
    case (c)
      C_ACT: begin
        m_open[b] = 1'b1;
        m_row[b]  = row;
        t_act[b]  = now;
        t_rd[b]   = NEVER;
        t_wr[b]   = NEVER;
        for (int k = 3; k > 0; k--) acts[k] = acts[k-1];
        acts[0] = now;
      end
      C_RD:  t_rd[b] = now;
      C_WR:  t_wr[b] = now;
      default: begin
        m_open[b] = 1'b0;
        t_pre[b]  = now;
      end
    endcase
  endfunction

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  function automatic void cmp(string name, int b, logic got, bit exp);
    if (got !== exp) flag($sformatf("%s[%0d]:%0b", name, b, exp), $sformatf("%s[%0d]:%0b", name, b, got));
  endfunction

  function automatic void check();
    for (int b = 0; b < 4; b++) begin
      cmp("is_open", b, is_open[b], m_open[b]);
      if (m_open[b] && open_row[b] !== ROWW'(m_row[b]))
        flag($sformatf("open_row[%0d]:0x%0h", b, m_row[b]), $sformatf("open_row[%0d]:0x%0h", b, open_row[b]));
      cmp("act_ok", b, act_ok[b], legal(b, C_ACT));
      cmp("rd_ok",  b, rd_ok[b],  legal(b, C_RD));
      cmp("wr_ok",  b, wr_ok[b],  legal(b, C_WR));
      cmp("pre_ok", b, pre_ok[b], legal(b, C_PRE));
    end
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
  task automatic step(bit v, int b, int c, int row);
    if (v && !legal(b, c)) $fatal(1, "tb bug: command %0d to bank %0d is not legal at edge %0d", c, b, now + 1);
    @(negedge clk);
    cmd_valid = v;
    cmd_bank  = v ? 2'(b) : 2'(rnd(4));
    cmd       = v ? 2'(c) : 2'(rnd(4));
    cmd_row   = (v && c == C_ACT) ? ROWW'(row) : ROWW'(rnd(NROWS));
    @(posedge clk);
    now++;
    if (v) apply(b, c, row);
  endtask

  task automatic idle(int n);
    repeat (n) step(1'b0, 0, 0, 0);
  endtask

  // Wait until command c to bank b is legal, then `extra` cycles more, then issue it.
  task automatic issue(int b, int c, int row = 0, int extra = 0);
    bit ready, go;
    int left, waited;
    ready  = 1'b0;
    go     = 1'b0;
    left   = extra;
    waited = 0;
    while (!go) begin
      if (!ready) ready = legal(b, c);
      go = ready && (left == 0);
      if (ready && !go) left--;
      if (!ready) waited++;
      if (waited > 500) $fatal(1, "tb bug: command %0d to bank %0d never becomes legal", c, b);
      step(go, b, c, row);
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
    cur = name;
    order.push_back(cur);
    do_reset();
  endtask

  // Random legal commands. p_issue: percent of cycles that try to issue a command. Each legal
  // command is entered w_act, w_col or w_pre times in the list of candidates.
  task automatic random_phase(int cycles, int p_issue, int w_act, int w_col, int w_pre);
    int cb [$];
    int cc [$];
    int pick;
    for (int i = 0; i < cycles; i++) begin
      cb.delete();
      cc.delete();
      if (rnd(100) < p_issue) begin
        for (int b = 0; b < 4; b++) begin
          for (int c = 0; c < 4; c++) begin
            if (legal(b, c)) begin
              repeat ((c == C_ACT) ? w_act : (c == C_PRE) ? w_pre : w_col) begin
                cb.push_back(b);
                cc.push_back(c);
              end
            end
          end
        end
      end
      pick = (cb.size() == 0) ? -1 : rnd(cb.size());
      if (pick < 0) step(1'b0, 0, 0, 0);
      else          step(1'b1, cb[pick], cc[pick], rnd(NROWS));
    end
  endtask

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    model_reset();

    begin_test("trrd_between_banks");
    issue(0, C_ACT, 1);
    issue(1, C_ACT, 2);            // T_RRD after the ACT to bank 0
    issue(2, C_ACT, 3, 1);         // one cycle later than needed
    issue(0, C_PRE);
    issue(1, C_PRE);
    issue(2, C_PRE);
    idle(FAW);
    issue(3, C_ACT, 4);
    issue(0, C_ACT, 5);
    issue(3, C_RD);
    issue(0, C_WR);
    issue(3, C_PRE);
    issue(1, C_ACT, 6);            // T_RRD still counts from the last ACT, to another bank
    issue(0, C_PRE);
    issue(1, C_PRE);
    idle(3);

    begin_test("tfaw_fifth_act_waits");
    // Four ACTs, each T_RRD after the one before, with banks closed early so that only T_FAW
    // holds back the fifth.
    issue(0, C_ACT, 1);
    issue(1, C_ACT, 2);
    issue(2, C_ACT, 3);
    issue(0, C_PRE);
    issue(3, C_ACT, 4);
    issue(1, C_PRE);
    issue(0, C_ACT, 5);            // the fifth: T_FAW after the first decides, not T_RRD or T_RP
    for (int k = 0; k < 7; k++) begin  // keep activating: close the oldest bank, open the closed one
      issue((k + 2) % 4, C_PRE);
      issue((k + 1) % 4, C_ACT, k + 6);
    end
    for (int b = 0; b < 4; b++) if (m_open[b]) issue(b, C_PRE);
    idle(FAW);
    // Irregular spacing: the fourth most recent ACT, not the last one, sets the limit.
    issue(0, C_ACT, 9);
    issue(1, C_ACT, 10, 1);
    issue(2, C_ACT, 11);
    issue(0, C_PRE);
    issue(3, C_ACT, 12);
    issue(1, C_PRE);
    issue(0, C_ACT, 13);           // T_FAW after the first ACT
    issue(2, C_PRE);
    issue(1, C_ACT, 14);           // T_FAW after the second ACT
    issue(3, C_PRE);
    issue(2, C_ACT, 15);
    for (int b = 0; b < 4; b++) if (m_open[b]) issue(b, C_PRE);
    idle(3);

    begin_test("banks_independent");
    issue(0, C_ACT, 3);
    issue(0, C_RD);
    issue(1, C_ACT, 7);            // bank 1 opens while bank 0 is open
    issue(0, C_WR);
    issue(1, C_RD, 0, 1);          // a RD to bank 1 does not move bank 0's PRE limit
    issue(0, C_PRE);
    issue(2, C_ACT, 9);            // right after bank 0's PRE: bank 0's T_RP does not block bank 2
    issue(1, C_WR);
    issue(2, C_WR);
    issue(1, C_PRE);
    issue(0, C_ACT, 3);
    issue(3, C_ACT, 15);
    issue(2, C_PRE);
    issue(3, C_RD);
    issue(0, C_RD);
    issue(3, C_PRE);
    issue(0, C_PRE);
    idle(3);

    begin_test("random_legal_commands");
    random_phase(600, 100, 4, 1, 4);   // many ACTs and PREs: T_RRD and T_FAW decide often
    random_phase(600, 70, 1, 2, 1);
    random_phase(600, 30, 1, 1, 2);
    random_phase(600, 100, 3, 2, 2);

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    $display("DONE");
    $finish;
  end
endmodule
