// Hidden testbench for age_tracker_pick (age_tracker plus a combinational pick of the oldest valid ready entry).
// The same tests run on three instances (DEPTH = 16, 5 and 2). Inputs are driven on the falling
// edge, and every entry's age is checked twice per cycle: just after the rising edge (new value)
// and just after the inputs change (value must not have moved: age changes only at a rising edge).
// The model keeps the allocation order; only legal operations are ever driven.

module age_unit #(parameter int D = 16);
  localparam int W = $clog2(D);

  logic         clk = 1'b0;
  logic         rst_n = 1'b0;
  logic         alloc_valid = 1'b0, dealloc_valid = 1'b0;
  logic [W-1:0] alloc_idx = '0, dealloc_idx = '0;
  logic [W-1:0] age [0:D-1];
  logic [D-1:0] ready = '0;
  logic         pick_valid;
  logic [W-1:0] pick_idx;
  logic [D-1:0] next_ready = '0;  // ready mask used by the next cycles
  bit           rand_ready = 1'b0;
  bit           done = 1'b0;
  int           cycle = 0;

  age_tracker_pick #(.DEPTH(D), .WIDTH(W)) dut (
    .clk(clk), .rst_n(rst_n),
    .alloc_valid(alloc_valid), .alloc_idx(alloc_idx),
    .dealloc_valid(dealloc_valid), .dealloc_idx(dealloc_idx),
    .age(age), .ready(ready), .pick_valid(pick_valid), .pick_idx(pick_idx)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  // Model: q holds the valid entries, oldest first.
  int    q [$];
  int    exp_age [D];
  bit    vld [D];
  string cur;
  string order [$];
  string first_fail [string];
  logic [31:0] rng = 32'h2468ace1;

  function automatic int rnd(int n);
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return int'((rng >> 4) % 32'(n));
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

  function automatic void rebuild();
    for (int i = 0; i < D; i++) begin
      vld[i] = 1'b0;
      exp_age[i] = D - 1;
    end
    for (int p = 0; p < q.size(); p++) begin
      vld[q[p]] = 1'b1;
      exp_age[q[p]] = q.size() - 1 - p;
    end
  endfunction

  function automatic void check();
    int ep;
    for (int i = 0; i < D; i++) begin
      if (age[i] !== W'(exp_age[i]) && !first_fail.exists(cur))
        first_fail[cur] = $sformatf("cycle=%0d expected=DEPTH%0d:age[%0d]=%0d got=DEPTH%0d:age[%0d]=%0d",
                                    cycle, D, i, exp_age[i], D, i, age[i]);
    end
    // oldest valid ready entry: q is ordered oldest first
    ep = -1;
    for (int p = q.size() - 1; p >= 0; p--) if (ready[q[p]]) ep = q[p];
    if (!first_fail.exists(cur)) begin
      if (pick_valid !== (ep >= 0))
        first_fail[cur] = $sformatf("cycle=%0d expected=DEPTH%0d:pick_valid=%0d got=DEPTH%0d:pick_valid=%0b",
                                    cycle, D, ep >= 0, D, pick_valid);
      else if (ep >= 0 && pick_idx !== W'(ep))
        first_fail[cur] = $sformatf("cycle=%0d expected=DEPTH%0d:pick_idx=%0d got=DEPTH%0d:pick_idx=%0d",
                                    cycle, D, ep, D, pick_idx);
    end
  endfunction

  function automatic int gcd(int a, int b);
    return b == 0 ? a : gcd(b, a % b);
  endfunction

  // Scrambled order of all D indices.
  function automatic int perm(int i);
    int s = 7;
    while (gcd(s, D) != 1) s++;
    return (i * s + 3) % D;
  endfunction

  function automatic int any_free(int start);
    for (int k = 0; k < D; k++) if (!vld[(start + k) % D]) return (start + k) % D;
    return -1;
  endfunction

  function automatic int any_valid(int start);
    for (int k = 0; k < D; k++) if (vld[(start + k) % D]) return (start + k) % D;
    return -1;
  endfunction

  // One cycle. Indices of an operation that is not requested are driven with legal-looking junk.
  task automatic step(bit av, int ai, bit dv, int di);
    int pos;
    if (av && vld[ai]) $fatal(1, "tb bug: alloc of a valid entry");
    if (dv && !vld[di]) $fatal(1, "tb bug: dealloc of an invalid entry");
    if (av && dv && ai == di) $fatal(1, "tb bug: same index");
    @(negedge clk);
    alloc_valid   = av;
    dealloc_valid = dv;
    alloc_idx     = W'(av ? ai : rnd(D));
    dealloc_idx   = W'(dv ? di : rnd(D));
    if (rand_ready) begin
      next_ready = '0;
      for (int i = 0; i < D; i++) next_ready[i] = (rnd(100) < 40);
    end
    ready = next_ready;
    #1;
    check();  // nothing may change before the next rising edge
    @(posedge clk);
    if (dv) begin
      pos = -1;
      for (int p = 0; p < q.size(); p++) if (q[p] == di) pos = p;
      q.delete(pos);
    end
    if (av) q.push_back(ai);
    rebuild();
    #1;
    check();
  endtask

  task automatic idle(int n);
    repeat (n) step(1'b0, 0, 1'b0, 0);
  endtask

  task automatic do_reset();
    @(negedge clk);
    rst_n = 1'b0;
    alloc_valid = 1'b0;
    dealloc_valid = 1'b0;
    q.delete();
    rebuild();
    ready = '1;
    repeat (2) @(posedge clk);
    #1;
    check();
    rst_n = 1'b1;
  endtask

  task automatic begin_test(string name);
    cur = name;
    order.push_back(cur);
    do_reset();
  endtask

  task automatic fill(int n);
    for (int i = 0; i < n; i++) step(1'b1, perm(i), 1'b0, 0);
  endtask

  task automatic dealloc_one(int idx);
    step(1'b0, 0, 1'b1, idx);
  endtask

  // Position of the entry to free: 0 = oldest, 1 = youngest, 2 = middle.
  function automatic int pick(int kind);
    case (kind)
      0:       return q[0];
      1:       return q[q.size() - 1];
      default: return q[q.size() / 2];
    endcase
  endfunction

  task automatic random_traffic(int cycles, int pa, int pd);
    bit do_a, do_d;
    int ai, di, n;
    for (int c = 0; c < cycles; c++) begin
      do_a = (q.size() < D) && (rnd(100) < pa);
      do_d = (q.size() > 0) && (rnd(100) < pd);
      di = 0;
      ai = 0;
      if (do_d) begin
        case (rnd(4))
          0: di = q[0];
          1: di = q[q.size() - 1];
          default: di = q[rnd(q.size())];
        endcase
      end
      if (do_a) begin
        n = rnd(D);
        ai = any_free(n);
        if (do_d && ai == di) ai = any_free(di + 1);  // dealloc_idx is valid, so this cannot trigger
      end
      step(do_a, ai, do_d, di);
    end
  endtask

  // oldest valid entry, then second oldest etc. helpers on the model
  task automatic set_ready(logic [D-1:0] m);
    next_ready = m;
    rand_ready = 1'b0;
  endtask

  initial begin
    begin_test("reset_state");
    set_ready('1);
    idle(3);

    begin_test("pick_none_ready");
    fill(D);
    set_ready('0);
    idle(3);
    dealloc_one(pick(0));
    idle(2);

    begin_test("pick_one_ready");
    fill(D);
    for (int k = 0; k < 3; k++) begin
      int t;
      t = pick(k);
      set_ready(D'(1) << t);
      idle(2);
    end
    set_ready(D'(1) << pick(0));
    idle(1);

    begin_test("pick_several_ready");
    fill(D);
    set_ready('1);
    idle(2);
    set_ready((D'(1) << pick(1)) | (D'(1) << pick(2)));
    idle(2);
    set_ready((D'(1) << pick(1)) | (D'(1) << pick(2)) | (D'(1) << pick(0)));
    idle(2);
    set_ready('1 & ~(D'(1) << pick(0)));
    idle(2);

    begin_test("ready_on_invalid_ignored");
    fill(D / 2 > 0 ? D / 2 : 1);
    set_ready('1);
    idle(2);
    // only invalid entries are ready: nothing to pick
    begin
      logic [D-1:0] m;
      m = '0;
      for (int i = 0; i < D; i++) m[i] = !vld[i];
      set_ready(m);
    end
    idle(2);
    // valid entry plus all invalid entries ready
    begin
      logic [D-1:0] m;
      m = '0;
      for (int i = 0; i < D; i++) m[i] = !vld[i];
      m[pick(1)] = 1'b1;
      set_ready(m);
    end
    idle(2);

    begin_test("pick_follows_ages_after_dealloc");
    fill(D);
    set_ready('1);
    for (int k = 0; k < D; k++) begin
      idle(1);
      dealloc_one(pick(k % 2 == 0 ? 0 : 2));
    end
    fill(D);
    set_ready('1);
    for (int k = 0; k < D; k++) dealloc_one(pick(1));

    begin_test("pick_follows_ages_after_alloc");
    // entries become ready one by one in allocation order, picks must follow the age, not the index
    set_ready('1);
    for (int k = 0; k < D; k++) step(1'b1, perm(k), 1'b0, 0);
    set_ready('1);
    idle(1);
    for (int k = 0; k < D; k++) step(1'b0, 0, 1'b1, pick(0));

    begin_test("pick_same_cycle_alloc_dealloc");
    fill(D - 1);
    set_ready('1);
    for (int i = 0; i < 3 * D; i++) step(1'b1, any_free(i), 1'b1, pick(i % 3));
    idle(1);

    begin_test("random_ops");
    rand_ready = 1'b1;
    random_traffic(500, 60, 30);
    random_traffic(500, 30, 60);
    random_traffic(500, 50, 50);
    random_traffic(800, 85, 85);
    random_traffic(300, 95, 5);
    random_traffic(300, 5, 95);
    random_traffic(800, 70, 70);

    done = 1'b1;
  end
endmodule

module tb;
  age_unit #(.D(16)) u16 ();
  age_unit #(.D(5))  u5 ();
  age_unit #(.D(2))  u2 ();

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars(0, u16);
    while (!(u16.done && u5.done && u2.done)) #10;
    for (int i = 0; i < u16.n_tests(); i++) begin
      string n;
      string m;
      n = u16.test_name(i);
      m = u16.failmsg(n);
      if (m == "") m = u5.failmsg(n);
      if (m == "") m = u2.failmsg(n);
      if (m == "") $display("TEST %s PASS", n);
      else         $display("TEST %s FAIL %s", n, m);
    end
    $display("DONE");
    $finish;
  end
endmodule
