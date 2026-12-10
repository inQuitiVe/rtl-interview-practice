// Hidden testbench for frfcfs_pick_qos (frfcfs_pick plus a priority class stored with each entry).
// The same tests run on two instances, DEPTH = 8 with CAP = 4 and DEPTH = 5 with CAP = 2, and each
// test is reported once per instance with the suffix _d8c4 or _d5c2. Inputs are driven on the
// falling edge. pick_valid, and pick_idx when a pick is expected, are checked against a model twice
// per cycle: just after the inputs change, and just after the rising edge (new state, same inputs).
// The model keeps the valid entries in allocation order, oldest first, with each entry's class and
// bypass count. Only legal operations are driven: alloc_idx is always an invalid entry, and issue is
// 1 only when the model has a pick. alloc_prio carries random values while alloc_valid is 0.

module qos_unit #(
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
  logic         alloc_prio = 1'b0;
  logic [D-1:0] ready = '0;
  logic [D-1:0] row_hit = '0;
  logic         pick_valid;
  logic [W-1:0] pick_idx;
  logic         issue = 1'b0;
  bit           done = 1'b0;
  int           cycle = 0;

  frfcfs_pick_qos #(.DEPTH(D), .WIDTH(W), .CAP(C)) dut (
    .clk(clk), .rst_n(rst_n),
    .alloc_valid(alloc_valid), .alloc_idx(alloc_idx), .alloc_prio(alloc_prio),
    .ready(ready), .row_hit(row_hit),
    .pick_valid(pick_valid), .pick_idx(pick_idx),
    .issue(issue)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  // Model: q holds the valid entries, oldest first; pr is each entry's class (1 = high), cnt its
  // bypass count.
  int    q [$];
  int    cnt [D];
  bit    pr [D];
  bit    vld [D];
  bit    hit_attr [D];   // random traffic: whether an entry's row is open
  string cur;
  string order [$];
  string first_fail [string];
  logic [31:0] rng = SEED;
  // Coverage, printed only when compiled with +define+TB_COVERAGE.
  int    cov_forced = 0, cov_forced_low_over_high = 0, cov_blocked = 0, cov_high_over_low_hit = 0;
  int    cov_issue = 0;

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
    $display("COVERAGE %s cycles=%0d issues=%0d forced=%0d forced_low_over_ready_high=%0d blocked=%0d high_miss_over_older_low_hit=%0d",
             TAG, cycle, cov_issue, cov_forced, cov_forced_low_over_high, cov_blocked, cov_high_over_low_hit);
  endfunction

  function automatic logic [D-1:0] bitof(int x);
    return D'(1) << x;
  endfunction

  // Entry at age position p: 0 is the oldest valid entry, q.size() - 1 the youngest.
  function automatic logic [D-1:0] at(int p);
    return bitof(q[p]);
  endfunction

  function automatic logic [D-1:0] class_mask(bit c);
    logic [D-1:0] m;
    m = '0;
    for (int i = 0; i < D; i++) m[i] = vld[i] && pr[i] == c;
    return m;
  endfunction

  function automatic logic [D-1:0] rnd_mask(int pct);
    logic [D-1:0] m;
    m = '0;
    for (int i = 0; i < D; i++) m[i] = (rnd(100) < pct);
    return m;
  endfunction

  // Age position of the oldest valid entry of class c, or -1.
  function automatic int oldest_pos(bit c);
    for (int p = 0; p < q.size(); p++) if (pr[q[p]] == c) return p;
    return -1;
  endfunction

  // The expected pick: -1 when pick_valid must be 0.
  function automatic int model_pick(logic [D-1:0] rdy, logic [D-1:0] hit);
    bit c;
    bit any_high;
    if (q.size() == 0) return -1;
    if (cnt[q[0]] >= C) return rdy[q[0]] ? q[0] : -1;
    any_high = 1'b0;
    for (int p = 0; p < q.size(); p++) if (rdy[q[p]] && pr[q[p]]) any_high = 1'b1;
    c = any_high;
    for (int p = 0; p < q.size(); p++) if (rdy[q[p]] && pr[q[p]] == c && hit[q[p]]) return q[p];
    for (int p = 0; p < q.size(); p++) if (rdy[q[p]] && pr[q[p]] == c) return q[p];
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

  // One cycle: allocate entry ai with class ap if av; issue the expected pick if iss and there is one.
  task automatic step(bit av, int ai, bit ap, bit iss, logic [D-1:0] rdy, logic [D-1:0] hit);
    int e, pos;
    if (av && (ai < 0 || ai >= D || vld[ai])) $fatal(1, "tb bug: alloc of a valid entry");
    e = model_pick(rdy, hit);
    @(negedge clk);
    alloc_valid = av;
    alloc_idx   = W'(av ? ai : rnd(D));
    alloc_prio  = av ? ap : rnd(2) == 1;
    ready       = rdy;
    row_hit     = hit;
    issue       = iss && (e >= 0);
    #1;
    check();
    if (q.size() > 0 && cnt[q[0]] >= C) begin
      if (e < 0) cov_blocked++;
      else begin
        cov_forced++;
        if (!pr[e] && (rdy & class_mask(1'b1)) != '0) cov_forced_low_over_high++;
      end
    end else if (e >= 0 && pr[e] && !hit[e] && oldest_pos(1'b0) >= 0) begin
      for (int p = 0; p < q.size() && q[p] != e; p++)
        if (!pr[q[p]] && rdy[q[p]] && hit[q[p]]) begin
          cov_high_over_low_hit++;
          break;
        end
    end
    @(posedge clk);
    if (issue) begin
      cov_issue++;
      pos = -1;
      for (int p = 0; p < q.size(); p++) if (q[p] == e) pos = p;
      for (int p = 0; p < pos; p++) if (cnt[q[p]] < C) cnt[q[p]]++;
      q.delete(pos);
      vld[e] = 1'b0;
    end
    if (av) begin
      q.push_back(ai);
      vld[ai] = 1'b1;
      pr[ai]  = ap;
      cnt[ai] = 0;
    end
    #1;
    check();
  endtask

  task automatic idle(int n, logic [D-1:0] rdy, logic [D-1:0] hit);
    repeat (n) step(1'b0, 0, 1'b0, 1'b0, rdy, hit);
  endtask

  // Allocate n entries in scrambled index order, one per cycle; the k-th one gets class cls[k].
  task automatic fill(int n, logic [31:0] cls, logic [D-1:0] rdy, logic [D-1:0] hit);
    for (int k = 0; k < n; k++) step(1'b1, any_free(perm(k)), cls[k], 1'b0, rdy, hit);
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

  localparam logic [31:0] ALT    = 32'haaaa_aaaa;   // low, high, low, high, ... (oldest first)
  localparam logic [31:0] FIRST0 = 32'hffff_fffe;   // the oldest low, every other entry high
  localparam logic [31:0] FIRST1 = 32'h0000_0001;   // the oldest high, every other entry low

  // The oldest entry (class c0) is a row miss; ready high-priority row hits pass over it C times,
  // and every freed slot is refilled with a high-priority entry. Its count then reaches C.
  task automatic cap_oldest(bit c0);
    fill(D, c0 ? FIRST1 | 32'h2 : FIRST0, '0, '0);
    repeat (C) begin
      step(1'b0, 0, 1'b0, 1'b1, '1, ~at(0));
      step(1'b1, any_free(0), 1'b1, 1'b0, '1, ~at(0));
    end
  endtask

  task automatic random_traffic(int cycles, int pa, int phigh, int pi, int pr_, int ph, int pflip);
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
      rdy = rnd_mask(pr_);
      hit = rnd_mask(50);
      for (int i = 0; i < D; i++) if (vld[i]) hit[i] = hit_attr[i];
      step(do_a, ai, rnd(100) < phigh, rnd(100) < pi, rdy, hit);
    end
  endtask

  initial begin
    begin_test("reset_state");
    idle(3, '1, '1);                                             // nothing valid: no pick
    fill(D, ALT, '1, '1);
    idle(2, '1, '1);
    do_reset();                                                  // reset in the middle of traffic
    idle(3, '1, '1);
    step(1'b1, perm(3), 1'b0, 1'b0, '1, '1);
    step(1'b1, perm(1), 1'b1, 1'b0, '1, '0);
    idle(2, '1, '0);

    begin_test("high_before_low");
    fill(D, ALT, '0, '0);                                        // oldest low, then alternating
    idle(2, '1, class_mask(1'b0));                               // older low hits lose to a high miss
    idle(2, '1, '0);
    idle(2, class_mask(1'b0) | at(D - 1 - (D % 2)), class_mask(1'b0));   // the only ready high
    idle(2, class_mask(1'b0), at(2));                            // no high ready: the low class
    idle(2, class_mask(1'b0), '0);
    for (int k = 0; k < 4 * D; k++) idle(1, rnd_mask(60), rnd_mask(60));
    step(1'b0, 0, 1'b0, 1'b1, '1, class_mask(1'b0));             // a high miss goes before low hits
    step(1'b1, any_free(0), 1'b0, 1'b0, '1, class_mask(1'b0));
    idle(2, '1, class_mask(1'b0));

    begin_test("hit_first_within_class");
    fill(D, ALT, '0, '0);
    idle(2, '1, at(3));                                          // a high hit beats an older high miss
    idle(2, '1, at(0) | at(2) | at(3));
    idle(2, class_mask(1'b0), at(2));                            // a low hit beats an older low miss
    idle(2, class_mask(1'b0) | at(1), at(0) | at(2));            // a ready high miss still wins
    idle(2, ~at(3), at(3) | at(2));                              // a high hit that is not ready
    for (int k = 0; k < 4 * D; k++) idle(1, rnd_mask(60), rnd_mask(50));
    step(1'b0, 0, 1'b0, 1'b1, '1, at(3));
    idle(2, '1, '0);

    begin_test("oldest_within_class");
    fill(D, ALT, '0, '0);
    idle(2, '1, '1);                                             // every entry hits: the oldest high
    idle(2, '1, class_mask(1'b1) & ~at(1));
    idle(2, class_mask(1'b0), class_mask(1'b0));                 // only lows ready: the oldest low
    idle(2, class_mask(1'b0) & ~at(0), '0);
    do_reset();
    fill(D, 32'hffff_ffff, '0, '0);                              // all high: as frfcfs_pick
    for (int p = 1; p < D - 1; p++) idle(1, '1, at(p) | at(D - 1));
    idle(2, '1, '0);
    do_reset();
    fill(D, 32'h0, '0, '0);                                      // all low: as frfcfs_pick
    for (int p = 1; p < D - 1; p++) idle(1, '1, at(p) | at(D - 1));
    for (int k = 0; k < 2 * D; k++) begin                        // the oldest leaves, a slot is reused
      step(1'b0, 0, 1'b0, 1'b1, '1, '0);
      step(1'b1, any_free(rnd(D)), 1'b0, 1'b0, '1, '0);
    end
    for (int k = 0; k < 3 * D; k++) idle(1, rnd_mask(60), rnd_mask(50));

    begin_test("class_stored_at_alloc");
    fill(D, 32'h0, '0, '0);                                      // all low
    begin
      int x;
      x = q[0];
      step(1'b0, 0, 1'b0, 1'b1, '1, '0);                         // x leaves
      step(1'b1, x, 1'b1, 1'b0, '1, '0);                         // and comes back as high
      idle(4, '1, '0);                                           // x, the youngest, goes first
      idle(2, '1, ~bitof(x));
      x = q[D - 2];
      step(1'b0, 0, 1'b0, 1'b1, ~bitof(q[D - 1]), bitof(x));      // a low hit leaves
      step(1'b1, x, 1'b0, 1'b0, '1, '0);                         // and comes back as low
      idle(4, '1, bitof(x));
      idle(4, bitof(x) | at(0), '0);
    end
    for (int k = 0; k < 4 * D; k++) idle(1, rnd_mask(60), rnd_mask(50));

    begin_test("guard_counts_every_class");
    cap_oldest(1'b0);                                            // a low miss passed over by high hits
    idle(2, '1, ~at(0));                                         // it goes before ready high hits
    step(1'b0, 0, 1'b0, 1'b1, '1, ~at(0));
    idle(2, '1, ~at(0));
    do_reset();
    // The oldest is high but not ready; younger low hits pass over it.
    fill(D, FIRST1, '0, '0);
    repeat (C) begin
      step(1'b0, 0, 1'b0, 1'b1, ~at(0), ~at(0));
      step(1'b1, any_free(0), 1'b0, 1'b0, ~at(0), ~at(0));
    end
    idle(2, ~at(0), ~at(0));                                     // capped, not ready: low hits wait
    idle(2, '1, ~at(0));
    step(1'b0, 0, 1'b0, 1'b1, '1, '1);
    do_reset();
    // Every cycle an entry goes and a new one of either class arrives; only the youngest hits, so
    // the issued entry often passes over every older entry.
    fill(D - 1, ALT, '0, '0);
    for (int k = 0; k < 3 * C + D; k++)
      step(1'b1, any_free(0), k % 3 == 0, 1'b1, '1, at(q.size() - 1));

    begin_test("capped_low_blocks_high");
    cap_oldest(1'b0);
    idle(3, ~at(0), '1);                                         // high hits are ready but must wait
    step(1'b0, 0, 1'b0, 1'b1, ~at(0), '1);
    idle(1, at(0), '0);
    idle(2, ~at(0), ~at(0));
    step(1'b0, 0, 1'b0, 1'b1, '1, ~at(0));                       // it goes when ready
    idle(2, '1, ~at(0));
    do_reset();
    // The oldest is high, capped by younger high hits, and not ready: lows wait as well.
    cap_oldest(1'b1);
    idle(3, ~at(0), '1);
    idle(1, '1, '1);
    step(1'b0, 0, 1'b0, 1'b1, '1, '1);
    idle(2, '1, ~at(0));

    begin_test("alloc_and_issue_same_cycle");
    fill(D - 1, ALT, '0, '0);
    for (int k = 0; k < 6 * D; k++) begin
      logic [D-1:0] h;
      case (k % 4)
        0:       h = '0;
        1:       h = at(q.size() - 1);
        2:       h = at(q.size() / 2);
        default: h = rnd_mask(50);
      endcase
      step(1'b1, any_free(rnd(D)), rnd(2) == 1, 1'b1, '1, h);
    end
    idle(1, '1, '0);
    do_reset();
    fill(D / 2, ALT, '0, '0);
    for (int k = 0; k < 6 * D; k++)
      step(q.size() < D, any_free(rnd(D)), rnd(3) == 0, 1'b1, rnd_mask(70), rnd_mask(60));

    begin_test("random_ops");
    random_traffic(800, 60, 30, 60, 60, 70, 5);
    random_traffic(800, 90, 50, 90, 80, 85, 3);
    random_traffic(600, 40, 20, 50, 30, 50, 20);
    random_traffic(600, 95, 70, 95, 95, 90, 2);
    random_traffic(300, 20, 50, 80, 50, 50, 50);
    random_traffic(800, 70, 40, 70, 70, 60, 10);

    done = 1'b1;
  end
endmodule

module tb;
  qos_unit #(.D(8), .C(4), .TAG("d8c4"), .SEED(32'h1357_9bdf)) u8 ();
  qos_unit #(.D(5), .C(2), .TAG("d5c2"), .SEED(32'h0f1e_2d3c)) u5 ();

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
