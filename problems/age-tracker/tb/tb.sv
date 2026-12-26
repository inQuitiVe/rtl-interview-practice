// Hidden testbench for age_tracker.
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
  bit           done = 1'b0;
  int           cycle = 0;

  age_tracker #(.DEPTH(D), .WIDTH(W)) dut (
    .clk(clk), .rst_n(rst_n),
    .alloc_valid(alloc_valid), .alloc_idx(alloc_idx),
    .dealloc_valid(dealloc_valid), .dealloc_idx(dealloc_idx),
    .age(age)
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
    for (int i = 0; i < D; i++) begin
      if (age[i] !== W'(exp_age[i]) && !first_fail.exists(cur))
        first_fail[cur] = $sformatf("cycle=%0d expected=DEPTH%0d:age[%0d]=%0d got=DEPTH%0d:age[%0d]=%0d",
                                    cycle, D, i, exp_age[i], D, i, age[i]);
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

  initial begin
    begin_test("reset_state");
    idle(3);

    begin_test("alloc_sequence");
    fill(D - 1);
    idle(2);

    begin_test("fill_all_entries");
    fill(D);
    idle(2);

    begin_test("dealloc_oldest");
    fill(D);
    dealloc_one(pick(0));
    idle(1);
    dealloc_one(pick(0));
    idle(1);

    begin_test("dealloc_youngest");
    fill(D);
    dealloc_one(pick(1));
    idle(1);
    dealloc_one(pick(1));
    idle(1);

    begin_test("dealloc_middle");
    fill(D);
    dealloc_one(pick(2));
    idle(1);
    dealloc_one(pick(2));
    idle(1);

    begin_test("alloc_and_dealloc_same_cycle");
    // A single valid entry replaced by another one.
    fill(1);
    step(1'b1, any_free(0), 1'b1, q[0]);
    idle(1);
    // Three entries (or as many as fit), then replace the oldest, youngest and a middle one in turn.
    do_reset();
    fill(D > 4 ? 3 : D - 1);
    for (int i = 0; i < 3 * D; i++) begin
      step(1'b1, any_free(i), 1'b1, pick(i % 3));
    end
    // Nearly full table, same replacements.
    do_reset();
    fill(D - 1);
    for (int i = 0; i < 3 * D; i++) begin
      step(1'b1, any_free(i), 1'b1, pick(i % 3));
    end
    idle(1);

    begin_test("dealloc_then_reuse");
    fill(D);
    for (int k = 0; k < 3; k++) begin
      int x;
      x = pick(k);
      dealloc_one(x);
      idle(1);
      step(1'b1, x, 1'b0, 0);  // the freed index comes back as the youngest
      idle(1);
    end
    // reuse in the same cycle as another entry is freed
    for (int k = 0; k < 3; k++) begin
      int x, y;
      x = pick(k);
      dealloc_one(x);
      y = pick((k + 1) % 3);
      step(1'b1, x, 1'b1, y);
      step(1'b1, y, 1'b0, 0);
    end

    begin_test("drain_to_empty");
    fill(D);
    for (int k = 0; q.size() > 0; k++) dealloc_one(pick(k % 3));
    idle(2);
    fill(D);
    while (q.size() > 0) dealloc_one(pick(0));
    idle(1);
    fill(D);
    while (q.size() > 0) dealloc_one(pick(1));
    idle(1);

    begin_test("reset_clears_entries");
    fill(D);
    dealloc_one(pick(2));
    do_reset();
    idle(2);
    fill(D > 2 ? 3 : 2);
    do_reset();
    fill(1);
    idle(2);

    begin_test("idle_ignores_idx");
    fill(D - 1);
    idle(30);
    step(1'b1, any_free(0), 1'b1, pick(2));
    idle(30);

    begin_test("random_ops");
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
