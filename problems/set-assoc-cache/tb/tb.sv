// Hidden testbench for sa_cache. Every test runs on two instances, SETS = 4 / WAYS = 2 and
// SETS = 2 / WAYS = 4 (test names end in _s4w2 and _s2w4), both with ADDR_W = 8 and DATA_W = 8.
// The tb plays the core and the memory. The core sends one request at a time, holds it until it is
// accepted, and sends the next one only after the response. The memory starts each test with random
// contents, raises mem_req_ready at random and returns each read after a random delay.
// Inputs change on the falling edge; one time unit later every output is checked, and the handshakes
// are applied at the rising edge. A model of the cache (every cached line, least recently used first)
// gives, for each request, the exact memory requests it must cause (one write for a dirty victim, one
// read for a read miss, nothing else) and its read data, which is the last value written to that
// address. The tb also checks that a waiting memory request holds still, that the response comes
// after the request's memory traffic, and the time limit: at most 8 cycles per request that are not
// spent waiting for memory.

module sac_unit #(
  parameter int          S    = 4,
  parameter int          W    = 2,
  parameter string       TAG  = "s4w2",
  parameter logic [31:0] SEED = 32'h1234_5678
);
  localparam int AW    = 8;
  localparam int DW    = 8;
  localparam int TM    = 256 / S - 1;     // largest tag
  localparam int TW    = $clog2(TM + 1);  // tag bits
  localparam int BOUND = 8;               // cycles per request not spent waiting for memory

  logic          clk = 1'b0;
  logic          rst_n = 1'b0;
  logic          req_valid = 1'b0;
  logic          req_ready;
  logic          req_write = 1'b0;
  logic [AW-1:0] req_addr = '0;
  logic [DW-1:0] req_wdata = '0;
  logic          resp_valid;
  logic [DW-1:0] resp_rdata;
  logic          mem_req_valid;
  logic          mem_req_ready = 1'b0;
  logic          mem_req_write;
  logic [AW-1:0] mem_req_addr;
  logic [DW-1:0] mem_req_wdata;
  logic          mem_resp_valid = 1'b0;
  logic [DW-1:0] mem_resp_rdata = '0;
  bit            done = 1'b0;
  int            cycle = 0;

  sa_cache #(.ADDR_W(AW), .DATA_W(DW), .SETS(S), .WAYS(W)) dut (
    .clk(clk), .rst_n(rst_n),
    .req_valid(req_valid), .req_ready(req_ready), .req_write(req_write), .req_addr(req_addr),
    .req_wdata(req_wdata), .resp_valid(resp_valid), .resp_rdata(resp_rdata),
    .mem_req_valid(mem_req_valid), .mem_req_ready(mem_req_ready), .mem_req_write(mem_req_write),
    .mem_req_addr(mem_req_addr), .mem_req_wdata(mem_req_wdata),
    .mem_resp_valid(mem_resp_valid), .mem_resp_rdata(mem_resp_rdata)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  typedef struct {
    logic [AW-1:0] a;
    bit            dirty;
  } line_t;

  typedef struct {
    logic [AW-1:0] a;
    logic [DW-1:0] d;
    int            left;  // cycles until the data is driven
    bit            fill;  // this is the read the current request needs
  } rd_t;

  logic [DW-1:0] mem    [256];  // the memory
  logic [DW-1:0] golden [256];  // last value written to each address (memory at the last reset, then core writes)
  line_t         lines  [$];    // model: the cached lines, least recently used first
  rd_t           rq     [$];    // accepted memory reads still waiting for their data

  // Memory timing: mem_req_ready is 1 with probability p_rdy percent; read data comes lat_lo..lat_hi
  // cycles after the read is accepted.
  int            p_rdy, lat_lo, lat_hi;

  // The current core request.
  bit            cur_on;   // presented and not answered yet
  bit            cur_acc;  // accepted at an earlier edge
  bit            cur_w;
  logic [AW-1:0] cur_a;
  logic [DW-1:0] cur_d;
  bit            exp_wb, wb_got;
  logic [AW-1:0] exp_wb_a;
  logic [DW-1:0] exp_wb_d;
  bit            exp_fill, fill_sent, fill_got;
  logic [AW-1:0] exp_fill_a;
  logic [DW-1:0] exp_rdata;
  int            nonwait;  // cycles of this request not spent waiting for memory
  int            ncyc;
  bit            dead;     // a request never finished: skip the rest of the test

  // The memory request of the previous cycle, for the hold check.
  bit            prev_stall;
  logic          prev_mw;
  logic [AW-1:0] prev_ma;
  logic [DW-1:0] prev_md;

  logic [31:0]   rng = SEED;
  string         cur;
  string         order [$];
  string         first_fail [string];

  function automatic int rnd(int n);
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return int'((rng >> 4) % 32'(n));
  endfunction

  function automatic bit chance(int pct);
    return rnd(100) < pct;
  endfunction

  function automatic int n_tests();
    return order.size();
  endfunction

  function automatic string test_name(int i);
    return order[i];
  endfunction

  function automatic string failmsg(string name);
    if (first_fail.exists(name)) return first_fail[name];
    return "";
  endfunction

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  // Address of tag t in set s.
  function automatic logic [AW-1:0] adr(int t, int s);
    return AW'(t * S + s);
  endfunction

  // Built with if/else: a ?: between strings pads the shorter one with spaces.
  function automatic string mreq(logic w, logic [AW-1:0] a, logic [DW-1:0] d);
    if (w) return $sformatf("mem_write:%02h=%02h", a, d);
    return $sformatf("mem_read:%02h", a);
  endfunction

  // The memory requests the current request still has to make.
  function automatic string pending();
    string s;
    s = "";
    if (cur_on && exp_wb && !wb_got) s = mreq(1'b1, exp_wb_a, exp_wb_d);
    if (cur_on && exp_fill && !fill_sent) begin
      if (s == "") s = mreq(1'b0, exp_fill_a, '0);
      else s = {s, "_or_", mreq(1'b0, exp_fill_a, '0)};
    end
    if (s == "") s = "no_mem_request";
    return s;
  endfunction

  // New write data for address a, always different from its current value.
  function automatic logic [DW-1:0] nd(logic [AW-1:0] a);
    logic [DW-1:0] d;
    do d = DW'(rnd(256)); while (d == golden[a]);
    return d;
  endfunction

  // Applies one request to the model and sets what the DUT must do for it.
  function automatic void model(bit w, logic [AW-1:0] a, logic [DW-1:0] d);
    int    hit_i, lru_i, n;
    line_t l;
    hit_i = -1;
    lru_i = -1;
    n     = 0;
    foreach (lines[i]) begin
      if (int'(lines[i].a) % S == int'(a) % S) begin
        n++;
        if (lru_i < 0) lru_i = i;
        if (lines[i].a == a) hit_i = i;
      end
    end
    exp_wb     = 1'b0;
    exp_fill   = 1'b0;
    exp_fill_a = a;
    exp_rdata  = golden[a];
    if (hit_i >= 0) begin
      l = lines[hit_i];
      lines.delete(hit_i);
    end else begin
      if (n == W) begin
        if (lines[lru_i].dirty) begin
          exp_wb   = 1'b1;
          exp_wb_a = lines[lru_i].a;
          exp_wb_d = golden[lines[lru_i].a];
        end
        lines.delete(lru_i);
      end
      l.a      = a;
      l.dirty  = 1'b0;
      exp_fill = !w;
    end
    if (w) begin
      l.dirty   = 1'b1;
      golden[a] = d;
    end
    lines.push_back(l);
  endfunction

  // A memory request accepted at this rising edge.
  function automatic void mem_accept(logic w, logic [AW-1:0] a, logic [DW-1:0] d);
    rd_t r;
    if (w) begin
      if (cur_on && exp_wb && !wb_got && a == exp_wb_a && d == exp_wb_d) wb_got = 1'b1;
      else flag(pending(), mreq(1'b1, a, d));
      mem[a] = d;
    end else begin
      r.a    = a;
      r.d    = mem[a];
      r.left = lat_lo - 1 + rnd(lat_hi - lat_lo + 1);
      r.fill = 1'b0;
      if (rq.size() != 0) flag("one_mem_read_at_a_time", {"second_", mreq(1'b0, a, '0)});
      else if (cur_on && exp_fill && !fill_sent && a == exp_fill_a) begin
        fill_sent = 1'b1;
        r.fill    = 1'b1;
      end
      else flag(pending(), mreq(1'b0, a, '0));
      rq.push_back(r);
    end
  endfunction

  // One clock cycle: drive inputs on the falling edge, check outputs, then apply the rising edge.
  task automatic cyc();
    bit            pres, deliver, waiting, resp_now;
    logic          s_rr, s_rv, s_mv, s_mw;
    logic [AW-1:0] s_ma;
    logic [DW-1:0] s_rd, s_md;
    @(negedge clk);
    pres      = cur_on && !cur_acc;
    req_valid = pres;
    if (pres) begin
      req_write = cur_w;
      req_addr  = cur_a;
      req_wdata = cur_d;
    end else begin
      req_write = 1'(rnd(2));
      req_addr  = AW'(rnd(256));
      req_wdata = DW'(rnd(256));
    end
    mem_req_ready  = chance(p_rdy);
    deliver        = (rq.size() != 0) && (rq[0].left <= 0);
    mem_resp_valid = deliver;
    if (deliver) mem_resp_rdata = rq[0].d;
    else         mem_resp_rdata = DW'(rnd(256));
    #1;
    s_rr = req_ready;
    s_rv = resp_valid;
    s_rd = resp_rdata;
    s_mv = mem_req_valid;
    s_mw = mem_req_write;
    s_ma = mem_req_addr;
    s_md = mem_req_wdata;

    if (prev_stall) begin
      if (s_mv !== 1'b1)
        flag({"mem_req_valid:1_holding_", mreq(prev_mw, prev_ma, prev_md)}, $sformatf("mem_req_valid:%b", s_mv));
      else if (s_mw !== prev_mw || s_ma !== prev_ma || (prev_mw && s_md !== prev_md))
        flag({"held_", mreq(prev_mw, prev_ma, prev_md)}, mreq(s_mw, s_ma, s_md));
    end
    if (!cur_on && s_mv !== 1'b0) flag("mem_req_valid:0_with_no_core_request", $sformatf("mem_req_valid:%b", s_mv));

    waiting = (s_mv === 1'b1 && !mem_req_ready) || (rq.size() != 0 && !deliver);
    if (cur_on && !waiting) nonwait++;

    resp_now = 1'b0;
    if (s_rv !== 1'b0) begin
      if (!cur_on) flag("resp_valid:0_with_no_request", $sformatf("resp_valid:%b", s_rv));
      else if (!cur_acc) flag("resp_valid:0_before_request_accepted", $sformatf("resp_valid:%b", s_rv));
      else begin
        resp_now = 1'b1;
        if (exp_fill && !fill_got && !(deliver && rq[0].fill))
          flag({mreq(1'b0, exp_fill_a, '0), "_data_before_resp"}, "resp_valid:1");
        else if (!cur_w && s_rd !== exp_rdata)
          flag($sformatf("resp_rdata:%02h_for_read_of_%02h", exp_rdata, cur_a), $sformatf("resp_rdata:%02h", s_rd));
      end
    end

    @(posedge clk);
    if (pres && s_rr === 1'b1) cur_acc = 1'b1;
    if (deliver) begin
      if (rq[0].fill) fill_got = 1'b1;
      void'(rq.pop_front());
    end
    foreach (rq[i]) rq[i].left = rq[i].left - 1;
    if (s_mv === 1'b1 && mem_req_ready) mem_accept(s_mw, s_ma, s_md);
    prev_stall = (s_mv === 1'b1) && !mem_req_ready;
    prev_mw    = s_mw;
    prev_ma    = s_ma;
    prev_md    = s_md;
    if (resp_now) begin
      if (exp_wb && !wb_got) flag({mreq(1'b1, exp_wb_a, exp_wb_d), "_before_resp"}, "resp_valid:1");
      else if (prev_stall) flag("no_mem_request_after_resp", mreq(s_mw, s_ma, s_md));
      else if (nonwait > BOUND)
        flag($sformatf("resp_within_%0d_cycles_not_waiting_for_memory", BOUND), $sformatf("resp_after_%0d", nonwait));
      cur_on = 1'b0;
    end else if (cur_on) begin
      ncyc++;
      if (nonwait > BOUND || ncyc > 2000) begin
        flag($sformatf("resp_within_%0d_cycles_not_waiting_for_memory", BOUND), "no_resp");
        dead   = 1'b1;
        cur_on = 1'b0;
      end
    end
  endtask

  // One core request, from the cycle it is presented to its response.
  task automatic op(bit w, logic [AW-1:0] a);
    logic [DW-1:0] d;
    if (w) d = nd(a);
    else   d = DW'(rnd(256));
    model(w, a, d);
    cur_on    = 1'b1;
    cur_acc   = 1'b0;
    cur_w     = w;
    cur_a     = a;
    cur_d     = d;
    wb_got    = 1'b0;
    fill_sent = 1'b0;
    fill_got  = 1'b0;
    nonwait   = 0;
    ncyc      = 0;
    while (cur_on) cyc();
  endtask

  // Reset the DUT. The cache loses its lines; memory keeps its contents.
  task automatic do_reset();
    @(negedge clk);
    rst_n          = 1'b0;
    req_valid      = 1'b0;
    mem_req_ready  = 1'b0;
    mem_resp_valid = 1'b0;
    rq.delete();
    lines.delete();
    cur_on     = 1'b0;
    cur_acc    = 1'b0;
    prev_stall = 1'b0;
    foreach (golden[i]) golden[i] = mem[i];
    repeat (2) @(posedge clk);
    #1;
    rst_n = 1'b1;
  endtask

  // The tests are first written down as a plan of steps and then run, so that each task above is
  // called from one place only (Verilator inlines tasks, and many call sites make the build slow).
  typedef enum int {P_RD, P_WR, P_GAP, P_RESET, P_MEM, P_TEST} pk_t;

  typedef struct {
    pk_t           k;
    logic [AW-1:0] a;
    int            x, y, z;
  } step_t;

  step_t plan  [$];
  string names [$];

  function automatic void q(pk_t k, logic [AW-1:0] a, int x, int y, int z);
    step_t st;
    st.k = k;
    st.a = a;
    st.x = x;
    st.y = y;
    st.z = z;
    plan.push_back(st);
  endfunction

  function automatic void rd(logic [AW-1:0] a); q(P_RD, a, 0, 0, 0); endfunction
  function automatic void wr(logic [AW-1:0] a); q(P_WR, a, 0, 0, 0); endfunction
  function automatic void gap(int n); q(P_GAP, '0, n, 0, 0); endfunction
  function automatic void reset_now(); q(P_RESET, '0, 0, 0, 0); endfunction

  function automatic void rw(bit w, logic [AW-1:0] a);
    if (w) wr(a);
    else   rd(a);
  endfunction

  // Memory timing from here on: mem_req_ready = 1 with probability pr percent, read data lo..hi
  // cycles after the read is accepted.
  function automatic void set_mem(int pr, int lo, int hi); q(P_MEM, '0, pr, lo, hi); endfunction

  function automatic void begin_test(string name);
    names.push_back(name);
    q(P_TEST, '0, names.size() - 1, 0, 0);
  endfunction

  // Random requests: tags from a pool of nt tags spread over the tag bits, any set.
  function automatic void random_ops(int n, int nt, int pw);
    repeat (n) rw(chance(pw), adr((rnd(nt) * 13 + 5) & TM, rnd(S)));
  endfunction

  // Each request is followed by 0 to 3 idle cycles. A new test re-fills the memory with random
  // data and resets the DUT.
  task automatic run();
    foreach (plan[i]) begin
      int n;
      n = 0;
      case (plan[i].k)
        P_RD, P_WR: begin
          if (!dead) begin
            op(plan[i].k == P_WR, plan[i].a);
            if (!chance(40)) n = 1 + rnd(3);
          end
        end
        P_GAP: n = plan[i].x;
        P_MEM: begin
          p_rdy  = plan[i].x;
          lat_lo = plan[i].y;
          lat_hi = plan[i].z;
        end
        P_TEST: begin
          cur = {names[plan[i].x], "_", TAG};
          order.push_back(cur);
          dead   = 1'b0;
          p_rdy  = 70;
          lat_lo = 1;
          lat_hi = 4;
          foreach (mem[j]) mem[j] = DW'(rnd(256));
        end
        default: ;
      endcase
      if (plan[i].k == P_RESET || plan[i].k == P_TEST) do_reset();
      repeat (n) cyc();
    end
  endtask

  initial begin
    begin_test("cold_read_miss");
    gap(2);
    for (int s = 0; s < S; s++) rd(adr(0, s));    // tag 0 right after reset: a miss
    for (int s = 0; s < S; s++) rd(adr(TM, s));
    for (int s = 0; s < S; s++) begin
      rd(adr(0, s));                              // hits now
      rd(adr(TM, s));
    end
    for (int s = 0; s < S; s++) begin
      wr(adr(0, s));                              // write hits: dirty lines
      wr(adr(TM, s));
    end
    gap(2);
    reset_now();                                  // every line invalid again; the dirty data is lost
    gap(1);
    for (int s = 0; s < S; s++) begin
      rd(adr(TM, s));                             // misses: memory still has the old values
      rd(adr(0, s));
    end
    for (int s = 0; s < S; s++) rd(adr(TM / 2, s));
    gap(3);

    begin_test("read_hit_no_memory_traffic");
    for (int k = 0; k < W; k++)
      for (int s = 0; s < S; s++) rd(adr(3 + 5 * k, s));   // fill every way of every set
    repeat (3 * S * W) begin
      int j;
      j = rnd(S * W);
      rd(adr(3 + 5 * (j / S), j % S));                      // all hits
    end
    for (int s = 0; s < S; s++) begin
      wr(adr(3, s));
      rd(adr(3, s));
      wr(adr(3, s));
      rd(adr(3, s));
    end
    for (int k = 0; k < W; k++)
      for (int s = 0; s < S; s++) rd(adr(3 + 5 * k, s));
    gap(3);

    begin_test("write_hit_then_evict_writes_back");
    for (int s = 0; s < S; s++) begin
      rd(adr(1, s));                              // clean line
      wr(adr(1, s));                              // write hits: now dirty
      wr(adr(1, s));
      for (int k = 0; k < W; k++) rd(adr(10 + k, s));  // the last one evicts it: write-back
      rd(adr(1, s));                              // a miss that gets the written value from memory
      rd(adr(1, s));
    end
    for (int s = 0; s < S; s++) begin
      rd(adr(20, s));
      wr(adr(20, s));
      rd(adr(20, s));
      for (int k = 0; k < W; k++) wr(adr(30 + k, s));
      rd(adr(20, s));
    end
    gap(3);

    begin_test("clean_eviction_no_writeback");
    for (int s = 0; s < S; s++)
      for (int k = 0; k < W + 2; k++) rd(adr(40 + k, s));  // two clean evictions per set
    for (int s = 0; s < S; s++) begin
      rd(adr(40, s));
      rd(adr(41 + W, s));
    end
    for (int s = 0; s < S; s++) begin             // only the dirty line among clean ones is written back
      wr(adr(50, s));
      rd(adr(51, s));
      for (int k = 0; k < W; k++) rd(adr(52 + k, s));
    end
    gap(3);

    begin_test("dirty_eviction_writeback_address");
    begin
      // Tags with different bit patterns: all ones, alternating, one bit, zero.
      automatic int pat [8] = '{TM, 'h55 & TM, 'haa & TM, 1, (TM + 1) / 2, 0, 'h33 & TM, 'hcc & TM};
      for (int k = 0; k < W; k++)
        for (int s = 0; s < S; s++) wr(adr(pat[k], s));      // write misses into free ways
      for (int k = 0; k < W; k++)
        for (int s = 0; s < S; s++) wr(adr(pat[W + k], s));  // each evicts a dirty line
      for (int k = 0; k < W; k++)
        for (int s = 0; s < S; s++) rd(adr(pat[k], s));      // read misses with dirty victims
      gap(3);
    end

    begin_test("lru_order");
    for (int s = 0; s < S; s++) begin
      // A, B (and more to fill the set), A, then C: C evicts B, not A.
      for (int k = 0; k < W; k++) wr(adr(40 + k, s));
      rd(adr(40, s));
      wr(adr(50, s));
      rd(adr(40, s));
      rd(adr(41, s));
    end
    for (int s = 0; s < S; s++) begin
      // Fill, use every other line from the top down, then evict them all one by one.
      for (int k = 0; k < W; k++) wr(adr(20 + k, s));
      for (int k = W - 2; k >= 0; k -= 2) begin
        if (k % 4 == 0) rd(adr(20 + k, s));
        else            wr(adr(20 + k, s));
      end
      for (int k = 0; k < W; k++) rd(adr(30 + k, s));
      for (int k = 0; k < W; k++) rd(adr(20 + k, s));
    end
    for (int s = 0; s < S; s++)
      repeat (5 * W) rw(chance(50), adr(10 + rnd(W + 1), s));
    gap(3);

    begin_test("write_miss_no_fill");
    for (int s = 0; s < S; s++) begin
      wr(adr(5, s));                              // empty set: installed dirty, no memory request
      rd(adr(5, s));
      for (int k = 1; k < W; k++) rd(adr(5 + k, s));
      rd(adr(5, s));                              // a clean line is now the least recently used
      wr(adr(15, s));                             // write miss, clean victim: no memory request at all
      wr(adr(16, s));
      rd(adr(15, s));
      rd(adr(16, s));
      for (int k = 0; k < W; k++) wr(adr(25 + k, s));  // write misses with dirty victims: write-backs only
      for (int k = 0; k < W; k++) rd(adr(25 + k, s));
      rd(adr(5, s));
      rd(adr(15, s));
      rd(adr(16, s));
    end
    gap(3);

    begin_test("same_set_conflicts");
    for (int s = 0; s < S; s++) begin
      // W + 1 lines of one set in turn: with LRU each access misses.
      for (int r = 0; r < 3; r++)
        for (int k = 0; k <= W; k++) rw(chance(50), adr(33 + 7 * k, s));
      // Tags that differ in one bit.
      wr(adr(21, s));
      for (int b = 0; b < TW; b++) begin
        wr(adr(21 ^ (1 << b), s));
        rd(adr(21, s));
        rd(adr(21 ^ (1 << b), s));
      end
      repeat (6 * W) rw(chance(50), adr(40 + rnd(W + 2), s));
    end
    gap(3);

    begin_test("memory_backpressure_and_latency");
    set_mem(15, 1, 30);
    for (int s = 0; s < S; s++)
      for (int k = 0; k < W; k++) wr(adr(2 + k, s));
    for (int s = 0; s < S; s++)
      for (int k = 0; k < W; k++) rd(adr(12 + k, s));      // each: a write-back and a fill
    random_ops(30, 2 * W, 60);
    set_mem(100, 1, 1);                                     // fastest memory
    random_ops(60, 2 * W, 50);
    set_mem(50, 8, 20);
    random_ops(30, 2 * W, 50);
    set_mem(5, 1, 3);
    random_ops(15, 2 * W, 70);
    gap(3);

    begin_test("random_ops");
    set_mem(70, 1, 4);
    random_ops(250, W + 1, 50);
    set_mem(40, 1, 8);
    random_ops(250, 3 * W, 30);
    set_mem(90, 1, 2);
    random_ops(150, W, 60);
    set_mem(25, 2, 12);
    random_ops(150, 2 * W, 50);
    gap(3);

    run();
    done = 1'b1;
  end
endmodule

module tb;
  sac_unit #(.S(4), .W(2), .TAG("s4w2"), .SEED(32'h5eed_ca42)) u42 ();
  sac_unit #(.S(2), .W(4), .TAG("s2w4"), .SEED(32'h0bad_f00d)) u24 ();

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    while (!(u42.done && u24.done)) #10;
    for (int i = 0; i < u42.n_tests(); i++) begin
      string n;
      string m;
      n = u42.test_name(i);
      m = u42.failmsg(n);
      if (m == "") $display("TEST %s PASS", n);
      else         $display("TEST %s FAIL %s", n, m);
    end
    for (int i = 0; i < u24.n_tests(); i++) begin
      string n;
      string m;
      n = u24.test_name(i);
      m = u24.failmsg(n);
      if (m == "") $display("TEST %s PASS", n);
      else         $display("TEST %s FAIL %s", n, m);
    end
    $display("DONE");
    $finish;
  end
endmodule
