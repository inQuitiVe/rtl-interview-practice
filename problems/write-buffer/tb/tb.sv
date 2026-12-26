// Hidden testbench for write_buffer. Every test runs on two instances, DEPTH = 4 and DEPTH = 3
// (test names end in _d4 and _d3), with ADDR_W = 8 and DATA_W = 16.
// Inputs are driven on the falling edge; one time unit later every output is checked against a
// model: in_ready, mem_valid and rd_hit in every cycle, mem_addr and mem_data whenever a write is
// held, and rd_data whenever the lookup should hit. The model is a queue of the held writes,
// oldest first. At each rising edge it drains the oldest write if mem_ready = 1 and accepts the
// offered write if in_valid = 1 and fewer than DEPTH writes were held, exactly as the statement says.

module wb_unit #(
  parameter int    D   = 4,
  parameter string TAG = "d4",
  parameter logic [31:0] SEED = 32'h1234_5678
);
  localparam int AW = 8;
  localparam int DW = 16;

  logic          clk = 1'b0;
  logic          rst_n = 1'b0;
  logic          in_valid = 1'b0;
  logic          in_ready;
  logic [AW-1:0] in_addr = '0;
  logic [DW-1:0] in_data = '0;
  logic          mem_valid;
  logic          mem_ready = 1'b0;
  logic [AW-1:0] mem_addr;
  logic [DW-1:0] mem_data;
  logic [AW-1:0] rd_addr = '0;
  logic          rd_hit;
  logic [DW-1:0] rd_data;
  bit            done = 1'b0;
  int            cycle = 0;

  write_buffer #(.DEPTH(D), .ADDR_W(AW), .DATA_W(DW)) dut (
    .clk(clk), .rst_n(rst_n),
    .in_valid(in_valid), .in_ready(in_ready), .in_addr(in_addr), .in_data(in_data),
    .mem_valid(mem_valid), .mem_ready(mem_ready), .mem_addr(mem_addr), .mem_data(mem_data),
    .rd_addr(rd_addr), .rd_hit(rd_hit), .rd_data(rd_data)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  // Addresses used by the directed tests. NONE is never written.
  localparam logic [AW-1:0] X = 8'h3c, Y = 8'ha5, Z = 8'h07, W = 8'h5a, NONE = 8'h99;

  typedef struct {
    logic [AW-1:0] a;
    logic [DW-1:0] d;
  } wr_t;

  wr_t           q [$];        // model: held writes, oldest first
  logic [DW-1:0] seq;          // unique data for the directed writes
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

  function automatic logic [DW-1:0] nd();
    seq = seq + 16'h0101;
    return seq;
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

  // Every output against the model, after the inputs of this cycle have settled.
  function automatic void check();
    bit            exp_ready, exp_valid, exp_hit;
    logic [DW-1:0] exp_data;
    exp_ready = (q.size() < D);
    exp_valid = (q.size() != 0);
    exp_hit   = 1'b0;
    exp_data  = '0;
    foreach (q[i]) begin
      if (q[i].a == rd_addr) begin
        exp_hit  = 1'b1;
        exp_data = q[i].d;  // later entries are younger, so the last match wins
      end
    end
    if (in_ready !== exp_ready) flag($sformatf("in_ready=%b", exp_ready), $sformatf("in_ready=%b", in_ready));
    if (mem_valid !== exp_valid) flag($sformatf("mem_valid=%b", exp_valid), $sformatf("mem_valid=%b", mem_valid));
    else if (exp_valid && (mem_addr !== q[0].a || mem_data !== q[0].d))
      flag($sformatf("mem_addr=%02h,mem_data=%04h", q[0].a, q[0].d), $sformatf("mem_addr=%02h,mem_data=%04h", mem_addr, mem_data));
    if (rd_hit !== exp_hit)
      flag($sformatf("rd_addr=%02h:rd_hit=%b", rd_addr, exp_hit), $sformatf("rd_addr=%02h:rd_hit=%b", rd_addr, rd_hit));
    else if (exp_hit && rd_data !== exp_data)
      flag($sformatf("rd_addr=%02h:rd_data=%04h", rd_addr, exp_data), $sformatf("rd_addr=%02h:rd_data=%04h", rd_addr, rd_data));
  endfunction

  // One clock cycle: drive the inputs on the falling edge, check, then apply the rising edge to the model.
  // Returns whether the offered write was accepted at that edge.
  task automatic cyc(bit iv, logic [AW-1:0] ia, logic [DW-1:0] id, bit mr, logic [AW-1:0] ra, output bit taken);
    wr_t w;
    bit pop;
    @(negedge clk);
    in_valid  = iv;
    in_addr   = ia;
    in_data   = id;
    mem_ready = mr;
    rd_addr   = ra;
    #1;
    check();
    @(posedge clk);
    pop   = mr && (q.size() != 0);
    taken = iv && (q.size() < D);
    if (pop) void'(q.pop_front());
    w.a = ia;
    w.d = id;
    if (taken) q.push_back(w);
  endtask

  // Shorthands. Inputs that do not matter in a cycle carry random junk.
  task automatic idle(bit mr, logic [AW-1:0] ra);
    bit t;
    cyc(1'b0, AW'(rnd(256)), DW'(rnd(65536)), mr, ra, t);
  endtask

  task automatic wr(logic [AW-1:0] a, bit mr, logic [AW-1:0] ra);
    bit t;
    cyc(1'b1, a, nd(), mr, ra, t);
  endtask

  // Offer one write and keep offering it until it is accepted; mem_ready is 1 with probability pmr.
  task automatic send(logic [AW-1:0] a, int pmr, logic [AW-1:0] ra);
    bit            t;
    logic [DW-1:0] d;
    d = nd();
    do cyc(1'b1, a, d, chance(pmr), ra, t); while (!t);
  endtask

  task automatic drain_all(logic [AW-1:0] ra);
    while (q.size() != 0) idle(1'b1, ra);
    idle(1'b1, ra);
  endtask

  // Move the storage position of the next write by k slots: k writes pass through, then the buffer is empty.
  task automatic rotate(int k);
    bit t;
    for (int i = 0; i < k; i++) cyc(1'b1, AW'(8'he0 + i), nd(), 1'b1, NONE, t);
    drain_all(NONE);
  endtask

  task automatic do_reset();
    @(negedge clk);
    rst_n     = 1'b0;
    in_valid  = 1'b0;
    mem_ready = 1'b0;
    q.delete();
    repeat (2) @(posedge clk);
    #1;
    rst_n = 1'b1;
  endtask

  task automatic begin_test(string name);
    cur = {name, "_", TAG};
    order.push_back(cur);
    do_reset();
  endtask

  initial begin
    seq = 16'h1000;

    begin_test("reset_state");
    idle(1'b0, X);
    idle(1'b1, 8'h00);
    idle(1'b0, NONE);
    wr(X, 1'b0, X);
    wr(Y, 1'b0, Y);
    idle(1'b0, X);
    do_reset();                 // reset while writes are held: they are gone
    idle(1'b0, X);
    idle(1'b1, Y);
    idle(1'b0, 8'h00);
    wr(Z, 1'b0, X);
    idle(1'b0, Z);
    drain_all(Z);

    begin_test("single_write_drains");
    wr(X, 1'b0, X);             // held from this edge on: on mem_* in the next cycle
    idle(1'b0, X);
    idle(1'b0, X);
    idle(1'b1, X);              // drains at this edge
    idle(1'b0, X);
    idle(1'b1, X);
    wr(Y, 1'b1, Y);             // mem_ready = 1 while empty: nothing to drain yet
    idle(1'b1, Y);              // drains at this edge
    idle(1'b1, Y);
    idle(1'b0, Y);

    begin_test("drain_order_with_backpressure");
    begin
      automatic logic [AW-1:0] pat [12] = '{X, Y, X, X, Z, Y, Y, X, W, W, W, Z};
      for (int r = 0; r < 4; r++)
        for (int i = 0; i < 12; i++) send(pat[i], 50, pat[(i + 1) % 12]);
      while (q.size() != 0) idle(chance(50), X);
      idle(1'b1, X);
    end

    begin_test("full_stalls_input");
    for (int i = 0; i < D; i++) wr(AW'(8'h20 + i), 1'b0, X);
    wr(X, 1'b0, X);             // full: not accepted
    wr(Y, 1'b0, X);
    wr(X, 1'b0, 8'h20);
    wr(Z, 1'b1, X);             // full, mem_ready = 1: in_ready stays 0 in this cycle, the oldest drains
    wr(W, 1'b0, W);             // one slot free now: accepted
    wr(X, 1'b0, X);             // full again: not accepted
    for (int i = 0; i < 2 * D; i++) wr(Y, 1'b1, X);  // full, then one in and one out per cycle
    drain_all(Y);

    begin_test("accept_and_drain_same_cycle");
    // From empty: one write held at a time.
    for (int i = 0; i < 3 * D; i++) wr(AW'(8'h30 + i % 5), 1'b1, AW'(8'h30 + i % 5));
    drain_all(X);
    // At DEPTH - 1 held: accepting and draining at the same edge keeps the buffer from filling.
    for (int i = 0; i < D - 1; i++) wr(AW'(8'h40 + i), 1'b0, X);
    for (int i = 0; i < 3 * D; i++) wr(AW'(8'h40 + i % 6), 1'b1, AW'(8'h40 + (i + 2) % 6));
    // From full.
    wr(Y, 1'b0, Y);
    for (int i = 0; i < 2 * D; i++) wr(AW'(8'h50 + i), 1'b1, Y);
    drain_all(X);

    begin_test("lookup_hit_and_miss");
    rotate(1);
    wr(X, 1'b0, X);
    wr(Y, 1'b0, X);
    wr(Z, 1'b0, Y);
    idle(1'b0, X);
    idle(1'b0, Y);
    idle(1'b0, Z);
    idle(1'b0, NONE);
    idle(1'b0, X ^ 8'h01);      // one address bit different: a miss
    idle(1'b0, X ^ 8'h80);
    idle(1'b0, Y ^ 8'h10);
    idle(1'b1, Y);
    idle(1'b0, X);
    idle(1'b0, Z);
    drain_all(Z);

    begin_test("lookup_youngest_of_three");
    for (int off = 0; off < D; off++) begin
      rotate(off);
      // Three writes to X held at once, other addresses between them when they fit.
      wr(X, 1'b0, X);
      for (int i = 0; i < D - 3; i++) wr(AW'(8'h60 + i), 1'b0, X);
      wr(X, 1'b0, X);
      wr(X, 1'b0, X);
      idle(1'b0, X);
      idle(1'b0, 8'h60);
      idle(1'b0, Z);
      idle(1'b0, X);
      // Drain one at a time: the youngest stays visible until it drains.
      while (q.size() != 0) begin
        idle(1'b1, X);
        idle(1'b0, X);
      end
      idle(1'b0, X);
      // Streaming: X every other write, with others between, while older writes drain.
      for (int i = 0; i < 4 * D; i++) begin
        logic [AW-1:0] a;
        a = (i % 2 == 0) ? X : ((i % 4 == 1) ? Y : Z);
        send(a, (i % 3 == 0) ? 80 : 30, (i % 5 == 4) ? Y : X);
      end
      while (q.size() != 0) idle(chance(50), X);
      idle(1'b1, X);
    end

    begin_test("lookup_excludes_incoming_write");
    wr(X, 1'b0, X);             // empty: the offered write is not looked up yet
    idle(1'b0, X);
    wr(X, 1'b0, X);             // the older X is seen, not the offered one
    idle(1'b0, X);
    wr(Y, 1'b0, Y);
    idle(1'b0, Y);
    while (q.size() < D) wr(AW'(8'h70 + q.size()), 1'b0, X);
    wr(X, 1'b0, X);             // full: never accepted, never seen
    wr(Z, 1'b0, Z);
    wr(X, 1'b1, X);             // full and draining: still not accepted
    wr(X, 1'b1, X);             // accepted at this edge, not seen in this cycle
    idle(1'b0, X);
    drain_all(X);
    wr(Z, 1'b1, Z);             // mem_ready = 1 and an offered write while empty
    idle(1'b0, Z);
    drain_all(Z);

    begin_test("lookup_includes_draining_write");
    wr(X, 1'b0, X);
    idle(1'b1, X);              // the only X drains at this edge: still a hit in this cycle
    idle(1'b0, X);
    wr(X, 1'b0, X);
    wr(Y, 1'b0, X);
    wr(X, 1'b1, X);             // old X drains, new X is offered: the draining one is seen
    idle(1'b0, X);
    idle(1'b1, Y);              // Y drains
    idle(1'b1, X);              // the last X drains
    idle(1'b0, X);
    drain_all(X);

    begin_test("lookup_misses_after_drain");
    wr(X, 1'b0, X);
    wr(Y, 1'b0, X);
    wr(X, 1'b0, X);
    idle(1'b1, X);              // older X drains
    idle(1'b0, X);
    idle(1'b1, Y);              // Y drains
    idle(1'b0, Y);
    idle(1'b1, X);              // younger X drains
    idle(1'b0, X);
    idle(1'b0, Y);
    wr(Z, 1'b0, X);
    idle(1'b0, X);
    drain_all(X);
    // Every slot has held a write to X; once they all drain, X must miss.
    for (int i = 0; i < D; i++) wr(X, 1'b0, X);
    drain_all(X);
    idle(1'b0, X);
    for (int i = 0; i < D; i++) wr(Y, 1'b1, X);
    drain_all(X);
    idle(1'b0, Y);

    begin_test("random_traffic");
    begin
      automatic int pin [5] = '{60, 85, 30, 70, 95};
      automatic int pmr [5] = '{50, 30, 85, 70, 10};
      automatic int len [5] = '{700, 500, 500, 700, 200};
      for (int p = 0; p < 5; p++) begin
        for (int c = 0; c < len[p]; c++) begin
          bit            t;
          logic [AW-1:0] ra;
          ra = chance(90) ? AW'(8'h10 + rnd(5)) : AW'(rnd(256));
          cyc(chance(pin[p]), AW'(8'h10 + rnd(5)), DW'(rnd(65536)), chance(pmr[p]), ra, t);
        end
      end
      while (q.size() != 0) idle(chance(50), AW'(8'h10 + rnd(5)));
      idle(1'b1, 8'h10);
    end

    done = 1'b1;
  end
endmodule

module tb;
  wb_unit #(.D(4), .TAG("d4"), .SEED(32'h2468_ace1)) u4 ();
  wb_unit #(.D(3), .TAG("d3"), .SEED(32'h1357_bdf9)) u3 ();

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    while (!(u4.done && u3.done)) #10;
    for (int i = 0; i < u4.n_tests(); i++) begin
      string n;
      string m;
      n = u4.test_name(i);
      m = u4.failmsg(n);
      if (m == "") $display("TEST %s PASS", n);
      else         $display("TEST %s FAIL %s", n, m);
    end
    for (int i = 0; i < u3.n_tests(); i++) begin
      string n;
      string m;
      n = u3.test_name(i);
      m = u3.failmsg(n);
      if (m == "") $display("TEST %s PASS", n);
      else         $display("TEST %s FAIL %s", n, m);
    end
    $display("DONE");
    $finish;
  end
endmodule
