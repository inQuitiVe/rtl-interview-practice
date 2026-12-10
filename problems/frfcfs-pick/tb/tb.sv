// Hidden testbench for frfcfs_pick.
// The same tests run on two instances, DEPTH = 8 with CAP = 4 and DEPTH = 5 with CAP = 2, and each
// test is reported once per instance with the suffix _d8c4 or _d5c2. Inputs are driven on the
// falling edge. pick_valid, and pick_idx when a pick is expected, are checked against a model twice
// per cycle: just after the inputs change, and just after the rising edge (new state, same inputs).
// The model keeps the valid entries in allocation order, oldest first, and a bypass count for each.
// Only legal operations are driven: alloc_idx is always an invalid entry, and issue is 1 only when
// the model has a pick.

module pick_unit #(
  parameter int          D    = 8,
  parameter int          C    = 4,
  parameter string       TAG  = "d8c4",
  parameter logic [31:0] SEED = 32'h2468ace1
);
  localparam int W = $clog2(D);

  logic         clk = 1'b0;
  logic         rst_n = 1'b0;
  logic         alloc_valid = 1'b0;
  logic [W-1:0] alloc_idx = '0;
  logic [D-1:0] ready = '0;
  logic [D-1:0] row_hit = '0;
  logic         pick_valid;
  logic [W-1:0] pick_idx;
  logic         issue = 1'b0;
  bit           done = 1'b0;
  int           cycle = 0;

  frfcfs_pick #(.DEPTH(D), .WIDTH(W), .CAP(C)) dut (
    .clk(clk), .rst_n(rst_n),
    .alloc_valid(alloc_valid), .alloc_idx(alloc_idx),
    .ready(ready), .row_hit(row_hit),
    .pick_valid(pick_valid), .pick_idx(pick_idx),
    .issue(issue)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  // Model: q holds the valid entries, oldest first; cnt is each entry's bypass count.
  int    q [$];
  int    cnt [D];
  bit    vld [D];
  bit    hit_attr [D];   // random traffic: whether an entry's row is open
  string cur;
  string order [$];
  string first_fail [string];
  logic [31:0] rng = SEED;
  // Coverage, printed only when compiled with +define+TB_COVERAGE.
  int    cov_forced = 0, cov_blocked = 0, cov_hit_over_miss = 0, cov_same_edge = 0, cov_issue = 0;

  function automatic int rnd(int n);
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return int'((rng >> 4) % 32'(n));
  endfunction

  function automatic int n_tests();
    return order.size();
  endfunction

  function automatic void report(int i);
    if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
    else $display("TEST %s PASS", order[i]);
  endfunction

  function automatic void print_coverage();
    $display("COVERAGE %s cycles=%0d issues=%0d forced=%0d blocked=%0d hit_over_older_miss=%0d alloc_and_issue=%0d",
             TAG, cycle, cov_issue, cov_forced, cov_blocked, cov_hit_over_miss, cov_same_edge);
  endfunction

  function automatic logic [D-1:0] bitof(int x);
    return D'(1) << x;
  endfunction

  // Entry at age position p: 0 is the oldest valid entry, q.size() - 1 the youngest.
  function automatic logic [D-1:0] at(int p);
    return bitof(q[p]);
  endfunction

  function automatic logic [D-1:0] valid_mask();
    logic [D-1:0] m;
    m = '0;
    for (int i = 0; i < D; i++) m[i] = vld[i];
    return m;
  endfunction

  function automatic logic [D-1:0] rnd_mask(int pct);
    logic [D-1:0] m;
    m = '0;
    for (int i = 0; i < D; i++) m[i] = (rnd(100) < pct);
    return m;
  endfunction

  // The expected pick: -1 when pick_valid must be 0.
  function automatic int model_pick(logic [D-1:0] rdy, logic [D-1:0] hit);
    if (q.size() == 0) return -1;
    if (cnt[q[0]] >= C) return rdy[q[0]] ? q[0] : -1;
    for (int p = 0; p < q.size(); p++) if (rdy[q[p]] && hit[q[p]]) return q[p];
    for (int p = 0; p < q.size(); p++) if (rdy[q[p]]) return q[p];
    return -1;
  endfunction

  function automatic void check();
    int e;
    if (first_fail.exists(cur)) return;
    e = model_pick(ready, row_hit);
    if (pick_valid !== (e >= 0))
      first_fail[cur] = $sformatf("cycle=%0d expected=pick_valid=%0d got=pick_valid=%0b",
                                  cycle, e >= 0, pick_valid);
    else if (e >= 0 && pick_idx !== W'(e))
      first_fail[cur] = $sformatf("cycle=%0d expected=pick_idx=%0d got=pick_idx=%0d",
                                  cycle, e, pick_idx);
  endfunction

  function automatic int any_free(int start);
    for (int k = 0; k < D; k++) if (!vld[(start + k) % D]) return (start + k) % D;
    return -1;
  endfunction

  function automatic int gcd(int a, int b);
    return b == 0 ? a : gcd(b, a % b);
  endfunction

  // Scrambled order of all D indices, so that age does not follow the index.
  function automatic int perm(int i);
    int s = 3;
    while (gcd(s, D) != 1) s++;
    return (i * s + 2) % D;
  endfunction

  // One cycle: allocate entry ai if av; issue the expected pick if iss and there is one.
  task automatic step(bit av, int ai, bit iss, logic [D-1:0] rdy, logic [D-1:0] hit);
    int e, pos;
    if (av && (ai < 0 || ai >= D || vld[ai])) $fatal(1, "tb bug: alloc of a valid entry");
    e = model_pick(rdy, hit);
    @(negedge clk);
    alloc_valid = av;
    alloc_idx   = W'(av ? ai : rnd(D));
    ready       = rdy;
    row_hit     = hit;
    issue       = iss && (e >= 0);
    #1;
    check();
    if (q.size() > 0 && cnt[q[0]] >= C) begin
      if (e >= 0) cov_forced++;
      else cov_blocked++;
    end else if (e >= 0 && e != q[0] && hit[e] && rdy[q[0]] && !hit[q[0]]) cov_hit_over_miss++;
    @(posedge clk);
    if (issue) begin
      cov_issue++;
      if (av) cov_same_edge++;
      pos = -1;
      for (int p = 0; p < q.size(); p++) if (q[p] == e) pos = p;
      for (int p = 0; p < pos; p++) if (cnt[q[p]] < C) cnt[q[p]]++;
      q.delete(pos);
      vld[e] = 1'b0;
    end
    if (av) begin
      q.push_back(ai);
      vld[ai] = 1'b1;
      cnt[ai] = 0;
    end
    #1;
    check();
  endtask

  task automatic idle(int n, logic [D-1:0] rdy, logic [D-1:0] hit);
    repeat (n) step(1'b0, 0, 1'b0, rdy, hit);
  endtask

  // Allocate n entries in scrambled index order, one per cycle.
  task automatic fill(int n, logic [D-1:0] rdy, logic [D-1:0] hit);
    for (int i = 0; i < n; i++) step(1'b1, any_free(perm(i)), 1'b0, rdy, hit);
  endtask

  task automatic do_reset();
    @(negedge clk);
    rst_n       = 1'b0;
    alloc_valid = 1'b0;
    issue       = 1'b0;
    ready       = '1;
    row_hit     = '1;
    q.delete();
    for (int i = 0; i < D; i++) begin
      vld[i] = 1'b0;
      cnt[i] = 0;
    end
    repeat (2) @(posedge clk);
    #1;
    check();
    rst_n = 1'b1;
  endtask

  task automatic begin_test(string name);
    cur = {name, "_", TAG};
    order.push_back(cur);
    do_reset();
  endtask

  // Fill the table, then let C row hits pass over the oldest entry (a row miss), refilling the
  // freed slot each time, so that the oldest entry's count reaches C. The two oldest entries are
  // misses when two_misses is set.
  task automatic cap_oldest(bit two_misses);
    logic [D-1:0] miss;
    fill(D, '0, '0);
    repeat (C) begin
      miss = two_misses ? (at(0) | at(1)) : at(0);
      step(1'b0, 0, 1'b1, '1, ~miss);
      step(1'b1, any_free(0), 1'b0, '1, ~miss);
    end
  endtask

  task automatic random_traffic(int cycles, int pa, int pi, int pr, int ph, int pflip);
    bit           do_a;
    int           ai;
    logic [D-1:0] rdy, hit;
    for (int c = 0; c < cycles; c++) begin
      do_a = (q.size() < D) && (rnd(100) < pa);
      ai = 0;
      if (do_a) begin
        ai = any_free(rnd(D));
        hit_attr[ai] = (rnd(100) < ph);
      end
      if (rnd(100) < pflip) begin
        int k;
        k = rnd(D);
        hit_attr[k] = !hit_attr[k];
      end
      rdy = rnd_mask(pr);
      hit = rnd_mask(50);
      for (int i = 0; i < D; i++) if (vld[i]) hit[i] = hit_attr[i];
      step(do_a, ai, rnd(100) < pi, rdy, hit);
    end
  endtask

  initial begin
    begin_test("reset_state");
    idle(3, '1, '1);               // nothing valid: no pick, even with every bit set
    fill(D, '1, '1);
    repeat (C) step(1'b0, 0, 1'b1, '1, ~at(0));
    idle(2, '1, ~at(0));
    do_reset();                    // reset in the middle of traffic
    idle(3, '1, '1);
    step(1'b1, perm(3), 1'b0, '1, '1);
    step(1'b1, perm(1), 1'b0, '1, '0);
    idle(2, '1, '0);

    begin_test("oldest_ready_no_hits");
    fill(D, '0, '0);
    for (int p = 0; p < D; p++) idle(1, at(p), '0);             // a single ready entry
    for (int p = 0; p < D; p++) begin                            // the ready entries are a suffix
      logic [D-1:0] m;
      m = '0;
      for (int k = p; k < D; k++) m |= at(k);
      idle(1, m, '0);
    end
    for (int p = 0; p < D - 1; p++) idle(1, at(p) | at(D - 1), '0);
    for (int k = 0; k < 3 * D; k++) idle(1, rnd_mask(40), '0);
    for (int k = 0; k < 2 * D; k++) begin                       // the oldest leaves, a slot is reused
      step(1'b0, 0, 1'b1, '1, '0);
      step(1'b1, any_free(rnd(D)), 1'b0, '1, '0);
    end
    for (int k = 0; k < 3 * D; k++) idle(1, rnd_mask(40), '0);
    idle(2, '0, '0);

    begin_test("row_hit_beats_older_miss");
    fill(D, '1, '0);
    for (int p = D - 1; p >= 1; p--) idle(1, '1, at(p));         // one hit beats every older miss
    for (int p = 1; p < D; p++) idle(1, ~at(p - 1), at(p));
    idle(1, '1, at(1) | at(D - 1));
    step(1'b0, 0, 1'b1, '1, at(D - 1));                          // the youngest (a hit) goes first
    step(1'b1, any_free(0), 1'b0, '1, '0);
    step(1'b0, 0, 1'b1, '1, '0);                                 // then the oldest miss
    do_reset();
    fill(D, '0, '0);
    for (int k = 0; k < 3 * D; k++) begin                        // hits among random ready entries
      logic [D-1:0] r;
      r = rnd_mask(60) | at(0);
      idle(1, r, bitof(q[1 + rnd(D - 1)]));
    end

    begin_test("oldest_among_hits");
    fill(D, '1, '1);
    for (int p = 1; p < D - 1; p++) begin                        // the hits are a suffix
      logic [D-1:0] m;
      m = '0;
      for (int k = p; k < D; k++) m |= at(k);
      idle(1, '1, m);
    end
    for (int p = 0; p < D - 1; p++) idle(1, '1, at(p) | at(D - 1));
    for (int p = 1; p < D - 1; p++) idle(1, '1, at(p) | at(p + 1));
    for (int k = 0; k < 2 * D; k++) begin                        // the oldest hit leaves, a slot is reused
      step(1'b0, 0, 1'b1, '1, '1);
      step(1'b1, any_free(rnd(D)), 1'b0, '1, '1);
    end
    for (int k = 0; k < 4 * D; k++) idle(1, rnd_mask(70), rnd_mask(50));

    begin_test("invalid_entries_ignored");
    fill(D / 2, '0, '0);
    idle(2, ~valid_mask(), ~valid_mask());                       // only invalid entries are ready
    idle(2, ~valid_mask() | at(q.size() - 1), ~valid_mask());    // the one valid ready entry is a miss
    idle(2, '1, ~valid_mask());                                  // invalid hits are ignored
    idle(2, '1, ~valid_mask() | at(q.size() - 1));
    begin
      int x;
      x = q[q.size() - 1];
      step(1'b0, 0, 1'b1, '1, at(q.size() - 1));                 // x leaves; its bits stay set
      idle(2, '1, bitof(x));
      idle(2, bitof(x), bitof(x));
    end
    while (q.size() > 0) step(1'b0, 0, 1'b1, '1, '0);
    idle(2, '1, '1);
    fill(D - 1, '0, '0);
    idle(2, ~valid_mask(), ~valid_mask());
    idle(2, '1, ~valid_mask());

    begin_test("hit_without_ready_ignored");
    fill(D, '0, '0);
    idle(2, ~at(1), at(1));                                      // a hit that is not ready
    idle(2, ~at(D - 1), at(D - 1));
    idle(2, at(2) | at(3), at(1) | at(3));                       // the ready hit, not the older ones
    idle(2, '0, '1);                                             // nothing ready
    idle(2, at(D - 1), ~at(D - 1));                              // the only ready entry is a miss
    for (int k = 0; k < 4 * D; k++) idle(1, rnd_mask(50), rnd_mask(50));
    step(1'b0, 0, 1'b1, ~at(1), at(1));                          // the oldest miss goes
    step(1'b1, any_free(0), 1'b0, ~at(1), at(1));
    idle(2, ~at(0), at(0));

    begin_test("bypass_cap_forces_oldest");
    // The oldest entry is a miss; younger hits pass over it until its count reaches CAP.
    cap_oldest(1'b0);
    idle(2, '1, ~at(0));
    step(1'b0, 0, 1'b1, '1, ~at(0));                             // the oldest goes
    idle(2, '1, ~at(0));
    // Two misses at the front: once the first goes, the second is capped too.
    do_reset();
    cap_oldest(1'b1);
    step(1'b0, 0, 1'b1, '1, ~(at(0) | at(1)));
    idle(1, '1, ~at(0));
    step(1'b0, 0, 1'b1, '1, ~at(0));
    idle(2, '1, ~at(0));
    // The youngest entry always hits and goes, passing over every older entry.
    do_reset();
    fill(D - 1, '0, '0);
    for (int k = 0; k < 3 * C + D; k++) step(1'b1, any_free(0), 1'b1, '1, at(q.size() - 1));

    begin_test("capped_oldest_not_ready_blocks_all");
    cap_oldest(1'b0);
    idle(3, ~at(0), '1);                                         // ready hits wait too
    step(1'b0, 0, 1'b1, ~at(0), '1);
    idle(1, at(0), '0);
    idle(2, ~at(0), ~at(0));
    step(1'b0, 0, 1'b1, '1, ~at(0));                             // it goes when ready
    idle(2, '1, ~at(0));
    do_reset();
    cap_oldest(1'b1);
    step(1'b0, 0, 1'b1, '1, ~(at(0) | at(1)));                   // the first capped entry goes
    idle(3, ~at(0), '1);                                         // the next one is capped, not ready
    step(1'b1, any_free(0), 1'b0, ~at(0), '1);
    idle(1, '1, '1);
    step(1'b0, 0, 1'b1, '1, '1);

    begin_test("alloc_and_issue_same_cycle");
    fill(D - 1, '0, '0);
    for (int k = 0; k < 6 * D; k++) begin
      logic [D-1:0] h;
      case (k % 4)
        0:       h = '0;                                         // the oldest goes
        1:       h = at(q.size() - 1);                           // the youngest goes
        2:       h = at(q.size() / 2);
        default: h = rnd_mask(50);
      endcase
      step(1'b1, any_free(rnd(D)), 1'b1, '1, h);
    end
    idle(1, '1, '0);
    do_reset();
    fill(1, '0, '0);
    for (int k = 0; k < 2 * D; k++) step(1'b1, any_free(rnd(D)), 1'b1, '1, '0);
    do_reset();
    fill(D / 2, '0, '0);
    for (int k = 0; k < 6 * D; k++) step(q.size() < D, any_free(rnd(D)), 1'b1, rnd_mask(70), rnd_mask(60));

    begin_test("reused_slot_starts_at_zero");
    // The slot of an entry whose count reached CAP is reused.
    cap_oldest(1'b0);
    begin
      int x;
      x = q[0];
      step(1'b0, 0, 1'b1, '1, ~at(0));                           // x goes
      step(1'b1, x, 1'b0, '1, '0);                               // x comes back as the youngest
      while (q[0] != x) step(1'b0, 0, 1'b1, '1, '0);             // every older entry goes
      while (q.size() < D) step(1'b1, any_free(0), 1'b0, '0, '0);
      repeat (C + 1) begin                                       // younger hits pass over x
        step(1'b0, 0, 1'b1, '1, ~bitof(x));
        if (q.size() < D) step(1'b1, any_free(0), 1'b0, '1, ~bitof(x));
      end
      idle(1, '1, ~bitof(x));
    end
    // The slot of an entry whose count was CAP - 1 is reused.
    do_reset();
    fill(D, '0, '0);
    repeat (C - 1) begin
      step(1'b0, 0, 1'b1, '1, ~at(0));
      step(1'b1, any_free(0), 1'b0, '1, ~at(0));
    end
    begin
      int x;
      x = q[0];
      step(1'b0, 0, 1'b1, '1, '1);                               // x goes as the oldest hit
      step(1'b1, x, 1'b0, '1, '0);
      while (q[0] != x) step(1'b0, 0, 1'b1, '1, '0);
      while (q.size() < D) step(1'b1, any_free(0), 1'b0, '0, '0);
      repeat (C + 1) begin
        step(1'b0, 0, 1'b1, '1, ~bitof(x));
        if (q.size() < D) step(1'b1, any_free(0), 1'b0, '1, ~bitof(x));
      end
    end

    begin_test("random_ops");
    random_traffic(800, 60, 60, 60, 70, 5);
    random_traffic(800, 90, 90, 80, 85, 3);
    random_traffic(600, 40, 50, 30, 50, 20);
    random_traffic(600, 95, 95, 95, 90, 2);
    random_traffic(300, 20, 80, 50, 50, 50);
    random_traffic(800, 70, 70, 70, 60, 10);

    done = 1'b1;
  end
endmodule

module tb;
  pick_unit #(.D(8), .C(4), .TAG("d8c4"), .SEED(32'h2468ace1)) u8 ();
  pick_unit #(.D(5), .C(2), .TAG("d5c2"), .SEED(32'h9e3779b9)) u5 ();

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars(0, u8);
    $dumpvars(0, u5);
    while (!(u8.done && u5.done)) #10;
    for (int i = 0; i < u8.n_tests(); i++) begin
      u8.report(i);
      u5.report(i);
    end
`ifdef TB_COVERAGE
    u8.print_coverage();
    u5.print_coverage();
`endif
    $display("DONE");
    $finish;
  end
endmodule
