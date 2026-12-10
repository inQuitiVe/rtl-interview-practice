// Hidden testbench for axil_regfile_fast. Every test runs on (ADDR_WIDTH, N_REGS) = (6, 8) and (4, 3).
// The testbench is the master. Inputs change on falling edges; every output is sampled just before the
// next rising edge, which is when the DUT samples the handshakes. Each master channel (AW, W, AR)
// offers queued requests, each after a chosen number of idle cycles, and keeps valid and payload until
// the request is taken; while valid is 0 the payload lines carry random junk. bready and rready are 1
// with a chosen probability in each cycle. A model checks every rule of axil_regfile:
//   - bvalid only while a write whose AW and W have both transferred is unanswered, and rvalid only
//     while a read whose AR has transferred is unanswered;
//   - a response that is valid and not taken stays valid with the same payload at the next edge;
//   - bresp, rresp and rdata against a register model: the n-th AW goes with the n-th W, writes take
//     effect in order, a read sees every write whose bvalid was 1 at or before its AR transfer, and may
//     also see later writes (in order) that had transferred before its rvalid rose;
//   - progress: with bready (rready) held at 1, bvalid (rvalid) is 1 by cycle t + 4, where t is the
//     latest of the cycles in which the write's AW and W (the read's AR) were first offered and the
//     cycle after the previous B (R) transfer;
//   - every request is answered when the traffic drains;
// and the throughput rule: in a stream that starts in cycle t from an idle module, with the valids kept
// at 1 and the ready held at 1, the first n requests are all answered by the end of cycle t + n + 2.
// Random numbers come from a private generator per checker, so every run is identical.
module tb_axil_checker #(
  parameter int    AW  = 6,
  parameter int    N   = 8,
  parameter string TAG = "a6n8"
) (
  output logic finished
);
  localparam int NIDX = 1 << (AW - 2);  // register indexes an address can name; N and above are unmapped

  logic          clk = 1'b0;
  logic          rst_n = 1'b0;
  logic          awvalid = 1'b0;
  logic          awready;
  logic [AW-1:0] awaddr = '0;
  logic          wvalid = 1'b0;
  logic          wready;
  logic [31:0]   wdata = '0;
  logic [3:0]    wstrb = '0;
  logic          bvalid;
  logic          bready = 1'b0;
  logic [1:0]    bresp;
  logic          arvalid = 1'b0;
  logic          arready;
  logic [AW-1:0] araddr = '0;
  logic          rvalid;
  logic          rready = 1'b0;
  logic [31:0]   rdata;
  logic [1:0]    rresp;
  int            cycle = 0;

  axil_regfile_fast #(.ADDR_WIDTH(AW), .N_REGS(N)) dut (
    .clk(clk), .rst_n(rst_n),
    .awvalid(awvalid), .awready(awready), .awaddr(awaddr),
    .wvalid(wvalid), .wready(wready), .wdata(wdata), .wstrb(wstrb),
    .bvalid(bvalid), .bready(bready), .bresp(bresp),
    .arvalid(arvalid), .arready(arready), .araddr(araddr),
    .rvalid(rvalid), .rready(rready), .rdata(rdata), .rresp(rresp)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  // xorshift32; one private stream per checker.
  int unsigned rng = 32'h2545F491 ^ 32'(AW * 64 + N);
  function automatic int unsigned rnd32();
    rng = rng ^ (rng << 13);
    rng = rng ^ (rng >> 17);
    rng = rng ^ (rng << 5);
    return rng;
  endfunction
  function automatic int rnd(int n);
    return int'(rnd32() % unsigned'(n));
  endfunction

  string cur;
  string order [$];
  string first_fail [string];

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  function automatic int max2(int a, int b);
    return (a > b) ? a : b;
  endfunction

  // ---------------- Master: queued requests ----------------
  typedef struct {
    logic [AW-1:0] addr;
    int            dly;   // idle cycles before the request is offered
  } areq_t;
  typedef struct {
    logic [31:0] data;
    logic [3:0]  strb;
    int          dly;
  } wreq_t;

  areq_t awq [$];
  wreq_t wq  [$];
  areq_t arq [$];
  bit    aw_on, w_on, ar_on;         // the head request is on the bus
  bit    aw_x, w_x, ar_x, b_x, r_x;  // what the coming (then: the last) rising edge transfers
  int    bready_pct, rready_pct;     // chance in percent that bready / rready is 1 in a cycle
  int    n_wr_issued, n_rd_issued;

  // ---------------- Model ----------------
  logic [31:0]   img_paired [N];  // registers with every write applied whose AW and W have transferred
  logic [31:0]   img_commit [N];  // registers with every write applied whose bvalid has been seen
  logic [AW-1:0] aw_got [$];      // transferred halves still waiting for their partner
  logic [31:0]   wd_got [$];
  logic [3:0]    ws_got [$];
  int            wr_idx [$];      // per write, in order: register index,
  bit            wr_err [$];      //   unmapped,
  logic [31:0]   wr_val [$];      //   the register's value right after this write
  int            n_paired, n_bdone;
  bit            b_seen;          // the response of write n_bdone has been seen
  bit            b_stalled;       // at the last edge bvalid was 1 and the response was not taken
  logic [1:0]    b_last;
  int            rd_idx [$];      // per read: register index,
  logic [31:0]   rd_base [$];     //   its value with every seen-bvalid write applied, at the AR transfer,
  int            rd_from [$];     //   the first write whose bvalid had not been seen then
  int            n_ar, n_rdone;
  bit            r_seen, r_stalled;
  logic [31:0]   r_last_data;
  logic [1:0]    r_last_resp;
  // Progress
  int            aw_rise [$], w_rise [$], ar_rise [$];  // cycle in which each request was first offered
  int            b_free, r_free;          // the cycle after the last B / R transfer
  int            bready_low, rready_low;  // the last cycle in which bready / rready was 0
  // Full-rate streams under check: number of the first write / read, and length (0: no stream)
  int            ws_first, ws_n, rs_first, rs_n;

  function automatic bit pending();
    return awq.size() != 0 || wq.size() != 0 || arq.size() != 0;
  endfunction

  function automatic bit idle();
    return !pending() && n_bdone == n_wr_issued && n_rdone == n_rd_issued;
  endfunction

  // A byte address of register idx; the two low bits are random, because they must be ignored.
  function automatic logic [AW-1:0] addr_of(int idx);
    return AW'(idx * 4 + rnd(4));
  endfunction

  function automatic void wr(int idx, logic [31:0] data, logic [3:0] strb, int aw_dly = 0, int w_dly = 0);
    areq_t a;
    wreq_t w;
    a.addr = addr_of(idx);
    a.dly  = aw_dly;
    w.data = data;
    w.strb = strb;
    w.dly  = w_dly;
    awq.push_back(a);
    wq.push_back(w);
    n_wr_issued++;
  endfunction

  function automatic void rd(int idx, int dly = 0);
    areq_t a;
    a.addr = addr_of(idx);
    a.dly  = dly;
    arq.push_back(a);
    n_rd_issued++;
  endfunction

  // Falling edge: retire what the last rising edge took, offer the next requests, set the readies.
  function automatic void drive();
    if (aw_on && aw_x) begin
      void'(awq.pop_front());
      aw_on = 1'b0;
    end
    if (!aw_on && awq.size() != 0) begin
      if (awq[0].dly > 0) awq[0].dly = awq[0].dly - 1;
      else begin
        aw_on = 1'b1;
        aw_rise.push_back(cycle);
      end
    end
    awvalid = aw_on;
    if (aw_on) awaddr = awq[0].addr;
    else       awaddr = AW'(rnd32());

    if (w_on && w_x) begin
      void'(wq.pop_front());
      w_on = 1'b0;
    end
    if (!w_on && wq.size() != 0) begin
      if (wq[0].dly > 0) wq[0].dly = wq[0].dly - 1;
      else begin
        w_on = 1'b1;
        w_rise.push_back(cycle);
      end
    end
    wvalid = w_on;
    if (w_on) begin
      wdata = wq[0].data;
      wstrb = wq[0].strb;
    end else begin
      wdata = rnd32();
      wstrb = 4'(rnd32());
    end

    if (ar_on && ar_x) begin
      void'(arq.pop_front());
      ar_on = 1'b0;
    end
    if (!ar_on && arq.size() != 0) begin
      if (arq[0].dly > 0) arq[0].dly = arq[0].dly - 1;
      else begin
        ar_on = 1'b1;
        ar_rise.push_back(cycle);
      end
    end
    arvalid = ar_on;
    if (ar_on) araddr = arq[0].addr;
    else       araddr = AW'(rnd32());

    bready = (rnd(100) < bready_pct);
    if (!bready) bready_low = cycle;
    rready = (rnd(100) < rready_pct);
    if (!rready) rready_low = cycle;
  endfunction

  // The write whose AW and W have both transferred: apply it to the paired image.
  function automatic void pair_write();
    logic [AW-1:0] a;
    logic [31:0]   d, v;
    logic [3:0]    s;
    int            idx;
    a   = aw_got.pop_front();
    d   = wd_got.pop_front();
    s   = ws_got.pop_front();
    idx = int'(a >> 2);
    v   = '0;
    if (idx < N) begin
      v = img_paired[idx];
      for (int k = 0; k < 4; k++) if (s[k]) v[8*k +: 8] = d[8*k +: 8];
      img_paired[idx] = v;
    end
    wr_idx.push_back(idx);
    wr_err.push_back(idx >= N);
    wr_val.push_back(v);
    n_paired++;
  endfunction

  // First sight of the response to read k.
  function automatic void check_read(int k);
    int    idx;
    bit    ok;
    string exp_s;
    idx = rd_idx[k];
    if (idx >= N) begin
      if (rdata !== 32'h0 || rresp !== 2'b10)
        flag("rdata:0x00000000_rresp:10", $sformatf("rdata:0x%08h_rresp:%b", rdata, rresp));
      return;
    end
    ok    = (rdata === rd_base[k]);
    exp_s = $sformatf("rdata:0x%08h", rd_base[k]);
    // Writes after the read's AR transfer whose two halves had transferred may also be visible.
    for (int j = rd_from[k]; j < n_paired; j++) begin
      if (wr_err[j] || wr_idx[j] != idx) continue;
      exp_s = {exp_s, $sformatf("_or_0x%08h", wr_val[j])};
      if (rdata === wr_val[j]) ok = 1'b1;
    end
    if (!ok || rresp !== 2'b00)
      flag({exp_s, "_rresp:00"}, $sformatf("rdata:0x%08h_rresp:%b", rdata, rresp));
  endfunction

  // Just before the rising edge: check every output and record what the edge transfers.
  function automatic void sample();
    logic [1:0] eresp;
    int         idx, t0, need;

    // B channel
    if (bvalid !== 1'b0 && bvalid !== 1'b1) flag("bvalid:0_or_1", $sformatf("bvalid:%b", bvalid));
    if (b_stalled && (bvalid !== 1'b1 || bresp !== b_last))
      flag($sformatf("bvalid:1_bresp:%b_held_until_taken", b_last), $sformatf("bvalid:%b_bresp:%b", bvalid, bresp));
    b_x       = 1'b0;
    b_stalled = 1'b0;
    if (bvalid === 1'b1) begin
      if (n_paired == n_bdone) begin
        flag("bvalid:0_until_the_aw_and_w_transfers_of_a_write", "bvalid:1");
      end else begin
        if (!b_seen) begin
          b_seen = 1'b1;
          eresp  = wr_err[n_bdone] ? 2'b10 : 2'b00;
          if (bresp !== eresp) flag($sformatf("bresp:%b", eresp), $sformatf("bresp:%b", bresp));
          if (!wr_err[n_bdone]) img_commit[wr_idx[n_bdone]] = wr_val[n_bdone];
        end
        b_x       = bready;
        b_stalled = !bready;
        b_last    = bresp;
        if (b_x) begin
          n_bdone++;
          b_seen = 1'b0;
          b_free = cycle + 1;
        end
      end
    end

    // R channel
    if (rvalid !== 1'b0 && rvalid !== 1'b1) flag("rvalid:0_or_1", $sformatf("rvalid:%b", rvalid));
    if (r_stalled && (rvalid !== 1'b1 || rdata !== r_last_data || rresp !== r_last_resp))
      flag($sformatf("rvalid:1_rdata:0x%08h_rresp:%b_held_until_taken", r_last_data, r_last_resp),
           $sformatf("rvalid:%b_rdata:0x%08h_rresp:%b", rvalid, rdata, rresp));
    r_x       = 1'b0;
    r_stalled = 1'b0;
    if (rvalid === 1'b1) begin
      if (n_ar == n_rdone) begin
        flag("rvalid:0_until_an_ar_transfer", "rvalid:1");
      end else begin
        if (!r_seen) begin
          r_seen = 1'b1;
          check_read(n_rdone);
        end
        r_x         = rready;
        r_stalled   = !rready;
        r_last_data = rdata;
        r_last_resp = rresp;
        if (r_x) begin
          n_rdone++;
          r_seen = 1'b0;
          r_free = cycle + 1;
        end
      end
    end

    // Progress of the oldest unanswered write and read
    if (!b_seen && n_bdone < aw_rise.size() && n_bdone < w_rise.size()) begin
      t0 = max2(max2(aw_rise[n_bdone], w_rise[n_bdone]), b_free);
      if (bready_low < t0 && cycle >= t0 + 4)
        flag($sformatf("bvalid:1_by_cycle_%0d", t0 + 4), "bvalid:0");
    end
    if (!r_seen && n_rdone < ar_rise.size()) begin
      t0 = max2(ar_rise[n_rdone], r_free);
      if (rready_low < t0 && cycle >= t0 + 4)
        flag($sformatf("rvalid:1_by_cycle_%0d", t0 + 4), "rvalid:0");
    end

    // Full rate: the first n requests of a stream that started in cycle t0 are answered by the end of
    // cycle t0 + n + 2.
    if (ws_n > 0 && ws_first < aw_rise.size() && ws_first < w_rise.size()) begin
      t0   = max2(aw_rise[ws_first], w_rise[ws_first]);
      need = cycle - t0 - 2;
      if (need > ws_n) need = ws_n;
      if (n_bdone - ws_first < need)
        flag($sformatf("stream_writes_answered:%0d", need), $sformatf("stream_writes_answered:%0d", n_bdone - ws_first));
    end
    if (rs_n > 0 && rs_first < ar_rise.size()) begin
      t0   = ar_rise[rs_first];
      need = cycle - t0 - 2;
      if (need > rs_n) need = rs_n;
      if (n_rdone - rs_first < need)
        flag($sformatf("stream_reads_answered:%0d", need), $sformatf("stream_reads_answered:%0d", n_rdone - rs_first));
    end

    // AW, W and AR transfers
    if (awvalid && awready !== 1'b0 && awready !== 1'b1) flag("awready:0_or_1", $sformatf("awready:%b", awready));
    if (wvalid && wready !== 1'b0 && wready !== 1'b1) flag("wready:0_or_1", $sformatf("wready:%b", wready));
    if (arvalid && arready !== 1'b0 && arready !== 1'b1) flag("arready:0_or_1", $sformatf("arready:%b", arready));
    aw_x = awvalid && (awready === 1'b1);
    w_x  = wvalid && (wready === 1'b1);
    ar_x = arvalid && (arready === 1'b1);
    if (aw_x) aw_got.push_back(awaddr);
    if (w_x) begin
      wd_got.push_back(wdata);
      ws_got.push_back(wstrb);
    end
    while (aw_got.size() != 0 && wd_got.size() != 0) pair_write();
    if (ar_x) begin
      idx = int'(araddr >> 2);
      rd_idx.push_back(idx);
      rd_base.push_back((idx < N) ? img_commit[idx] : 32'h0);
      rd_from.push_back(n_bdone + int'(b_seen));
      n_ar++;
    end
  endfunction

  // One clock cycle.
  task automatic cyc();
    @(negedge clk);
    drive();
    #4;
    sample();
  endtask

  // Reset with the master idle; the model and every queued request are cleared. rst_n is released
  // just after a rising edge, so the next cycle is the first one out of reset.
  task automatic reset_dut();
    @(negedge clk);
    rst_n   = 1'b0;
    awvalid = 1'b0;
    wvalid  = 1'b0;
    arvalid = 1'b0;
    bready  = 1'b0;
    rready  = 1'b0;
    awq.delete();
    wq.delete();
    arq.delete();
    {aw_on, w_on, ar_on, aw_x, w_x, ar_x, b_x, r_x} = '0;
    bready_pct  = 100;
    rready_pct  = 100;
    n_wr_issued = 0;
    n_rd_issued = 0;
    for (int i = 0; i < N; i++) begin
      img_paired[i] = '0;
      img_commit[i] = '0;
    end
    aw_got.delete();
    wd_got.delete();
    ws_got.delete();
    wr_idx.delete();
    wr_err.delete();
    wr_val.delete();
    rd_idx.delete();
    rd_base.delete();
    rd_from.delete();
    aw_rise.delete();
    w_rise.delete();
    ar_rise.delete();
    {n_paired, n_bdone, n_ar, n_rdone} = '0;
    {b_seen, b_stalled, r_seen, r_stalled} = '0;
    {ws_first, ws_n, rs_first, rs_n} = '0;
    repeat (2) @(posedge clk);
    #1;
    if (bvalid !== 1'b0 || rvalid !== 1'b0)
      flag("bvalid:0_rvalid:0_after_reset", $sformatf("bvalid:%b_rvalid:%b", bvalid, rvalid));
    rst_n      = 1'b1;
    b_free     = cycle;
    r_free     = cycle;
    bready_low = cycle - 1;
    rready_low = cycle - 1;
  endtask

  task automatic begin_test(string name);
    cur = {TAG, "_", name};
    order.push_back(cur);
    reset_dut();
  endtask

  // Run cycles until every queued request has been offered and taken (bounded).
  task automatic send_all(int limit);
    int n;
    n = 0;
    while (pending() && n < limit) begin
      cyc();
      n++;
    end
  endtask

  // Hold both readies at 1 until every request has been answered, then a few idle cycles in which
  // no response may appear.
  task automatic drain(int limit = 200);
    int n;
    bready_pct = 100;
    rready_pct = 100;
    n = 0;
    while (!idle() && n < limit) begin
      cyc();
      n++;
    end
    if (!idle())
      flag("every_request_answered",
           $sformatf("%0d_writes_%0d_reads_unanswered", n_wr_issued - n_bdone, n_rd_issued - n_rdone));
    repeat (3) cyc();
  endtask

  // A full-rate stream of n writes from an idle module: every AW and W is offered right after the
  // previous one is taken, so awvalid and wvalid stay 1.
  function automatic void write_stream(int n);
    ws_first = n_wr_issued;
    ws_n     = n;
    for (int k = 0; k < n; k++) wr((rnd(8) == 0) ? N + rnd(NIDX - N) : rnd(N), rnd32(), 4'(rnd(16)));
  endfunction

  function automatic void read_stream(int n);
    rs_first = n_rd_issued;
    rs_n     = n;
    for (int k = 0; k < n; k++) rd((rnd(8) == 0) ? N + rnd(NIDX - N) : rnd(N));
  endfunction

  function automatic void end_streams();
    ws_n = 0;
    rs_n = 0;
  endfunction

  initial begin
    int i;
    finished = 1'b0;

    // 32 writes back to back with bready held at 1: one write per cycle.
    begin_test("write_stream_full_rate");
    for (int r = 0; r < N; r++) wr(r, rnd32(), 4'hF);
    drain();
    write_stream(32);
    send_all(200);
    drain();
    end_streams();
    for (int r = 0; r < N; r++) rd(r);
    drain();

    // 32 reads back to back with rready held at 1: one read per cycle.
    begin_test("read_stream_full_rate");
    for (int r = 0; r < N; r++) wr(r, rnd32(), 4'hF);
    drain();
    read_stream(32);
    send_all(200);
    drain();
    end_streams();

    // A write stream and a read stream side by side, both at full rate.
    begin_test("both_streams_full_rate");
    for (int r = 0; r < N; r++) wr(r, rnd32(), 4'hF);
    drain();
    write_stream(32);
    read_stream(32);
    send_all(200);
    drain();
    end_streams();
    for (int r = 0; r < N; r++) rd(r);
    drain();

    // Back-to-back writes and reads while bready and rready drop to 0 for a few cycles at a time: the
    // waiting responses must hold, and no write or read may be lost while new requests keep coming.
    begin_test("stall_mid_stream");
    for (int k = 0; k < 40; k++) begin
      wr(rnd(N), rnd32(), 4'(rnd(16)));
      rd(rnd(N));
    end
    for (int c = 0; c < 400 && pending(); c++) begin
      bready_pct = (c % 11 < 3) ? 0 : 100;
      rready_pct = (c % 7 < 2) ? 0 : 100;
      cyc();
    end
    for (int k = 0; k < 40; k++) begin
      wr(rnd(N), rnd32(), 4'(rnd(16)));
      rd(rnd(N));
    end
    for (int c = 0; c < 400 && pending(); c++) begin
      bready_pct = (c % 20 < 8) ? 0 : 100;
      rready_pct = (c % 16 < 7) ? 0 : 100;
      cyc();
    end
    drain();
    for (int r = 0; r < N; r++) rd(r);
    drain();

    // Random addresses (some unmapped), data, strobes, idle gaps and backpressure on all five channels.
    begin_test("random_traffic");
    for (int phase = 0; phase < 4; phase++) begin
      int maxd;
      case (phase)
        0: begin bready_pct = 70; rready_pct = 70; maxd = 3; end
        1: begin bready_pct = 30; rready_pct = 85; maxd = 1; end
        2: begin bready_pct = 90; rready_pct = 25; maxd = 6; end
        default: begin bready_pct = 50; rready_pct = 50; maxd = 0; end
      endcase
      for (int k = 0; k < 100; k++) begin
        i = (rnd(8) == 0) ? N + rnd(NIDX - N) : rnd(N);
        wr(i, rnd32(), (rnd(3) == 0) ? 4'hF : 4'(rnd(16)), rnd(maxd + 1), rnd(maxd + 1));
        i = (rnd(8) == 0) ? N + rnd(NIDX - N) : rnd(N);
        rd(i, rnd(maxd + 1));
      end
      send_all(3000);
    end
    drain();

    foreach (order[k]) begin
      if (first_fail.exists(order[k])) $display("TEST %s FAIL %s", order[k], first_fail[order[k]]);
      else $display("TEST %s PASS", order[k]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic f_a, f_b;

  tb_axil_checker #(.AW(6), .N(8), .TAG("a6n8")) c_a (.finished(f_a));
  tb_axil_checker #(.AW(4), .N(3), .TAG("a4n3")) c_b (.finished(f_b));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f_a === 1'b1 && f_b === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
