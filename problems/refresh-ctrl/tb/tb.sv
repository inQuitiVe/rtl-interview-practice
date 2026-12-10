// Hidden testbench for refresh_ctrl.
// Every test runs on three parameter sets, reported with a suffix:
//   _default  T_REFI 20, T_RFC 6, MAX_OWED 8,  MAX_AHEAD 8  (the interface defaults)
//   _small    T_REFI 13, T_RFC 4, MAX_OWED 3,  MAX_AHEAD 2
//   _corner   T_REFI 33, T_RFC 1, MAX_OWED 17, MAX_AHEAD 0  (REF at every edge allowed, no pull-in, 6-bit counters)
// busy is driven on the falling edge. In every cycle, after busy has settled, ref_go, ref_urgent
// and blocked are checked against a model that keeps the owed count, the interval timer and the
// blocked cycles left. The model issues a REF in every cycle where its own ref_go is 1.
// After a REF at edge n, blocked is 1 in the cycles before edges n+1 .. n+T_RFC-1 (T_RFC - 1 cycles).
// A failure shows the model's owed count and the number of rising edges since reset release.

module refresh_unit #(
  parameter int          T_REFI    = 20,
  parameter int          T_RFC     = 6,
  parameter int          MAX_OWED  = 8,
  parameter int          MAX_AHEAD = 8,
  parameter string       TAG       = "default",
  parameter logic [31:0] SEED      = 32'h1357_9bdf
);
  logic clk = 1'b0;
  logic rst_n = 1'b0;
  logic busy = 1'b1;
  logic ref_go, ref_urgent, blocked;
  bit   done = 1'b0;
  int   cycle = 0;

  refresh_ctrl #(.T_REFI(T_REFI), .T_RFC(T_RFC), .MAX_OWED(MAX_OWED), .MAX_AHEAD(MAX_AHEAD)) dut (
    .clk(clk), .rst_n(rst_n), .busy(busy),
    .ref_go(ref_go), .ref_urgent(ref_urgent), .blocked(blocked)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  // Model state after the last rising edge.
  int m_owed;    // refreshes owed (negative: done ahead)
  int m_timer;   // edges since the last due refresh; a refresh is due at the edge after T_REFI - 1
  int m_blk;     // blocked cycles left (a REF loads T_RFC - 1)
  int m_edge;    // rising edges since reset release

  string       cur;
  string       order [$];
  string       first_fail [string];
  logic [31:0] rng = SEED;

  function automatic int rnd(int n);
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return int'((rng >> 4) % 32'(n));
  endfunction

  function automatic int min2(int a, int b);
    return (a < b) ? a : b;
  endfunction

  function automatic bit m_blocked();
    return m_blk > 0;
  endfunction

  function automatic bit m_urgent();
    return m_owed >= MAX_OWED;
  endfunction

  function automatic bit m_go(bit b);
    if (m_blocked()) return 1'b0;
    if (m_urgent())  return 1'b1;
    return !b && (m_owed > -MAX_AHEAD);
  endfunction

  function automatic void model_reset();
    m_owed  = 0;
    m_timer = 0;
    m_blk   = 0;
    m_edge  = 0;
  endfunction

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  function automatic void cmp(string name, logic got, bit exp);
    if (got !== exp)
      flag($sformatf("%s:%0b(owed=%0d,edge=%0d)", name, exp, m_owed, m_edge), $sformatf("%s:%0b", name, got));
  endfunction

  function automatic void check(bit b);
    cmp("blocked",    blocked,    m_blocked());
    cmp("ref_urgent", ref_urgent, m_urgent());
    cmp("ref_go",     ref_go,     m_go(b));
  endfunction

  // One clock cycle: drive busy after the falling edge, check the outputs once it has settled,
  // then let the rising edge update the model.
  task automatic step(bit b);
    bit g, tick;
    @(negedge clk);
    busy = b;
    #1;
    check(b);
    g = m_go(b);
    @(posedge clk);
    tick    = (m_timer == T_REFI - 1);
    m_timer = tick ? 0 : m_timer + 1;
    m_owed  = m_owed + int'(tick) - int'(g);
    if (g)              m_blk = T_RFC - 1;
    else if (m_blk > 0) m_blk = m_blk - 1;
    m_edge++;
    if (m_owed > MAX_OWED || m_owed < -MAX_AHEAD) $fatal(1, "tb bug: owed count %0d out of range", m_owed);
  endtask

  task automatic run(bit b, int n);
    repeat (n) step(b);
  endtask

  // Step with busy = b until the coming rising edge is one where a refresh becomes due.
  task automatic run_to_tick(bit b);
    while (m_timer != T_REFI - 1) step(b);
  endtask

  // Step with busy = 0 until the model issues a REF; the last step is the cycle with ref_go = 1.
  task automatic idle_until_ref();
    int guard;
    guard = 0;
    while (!m_go(1'b0)) begin
      step(1'b0);
      guard++;
      if (guard > T_REFI + T_RFC + 2) $fatal(1, "tb bug: no REF while idle");
    end
    step(1'b0);
  endtask

  // Step with busy = 0 until the owed count sits at -MAX_AHEAD and no window is running.
  task automatic idle_to_limit();
    int guard;
    guard = 0;
    while (m_owed != -MAX_AHEAD || m_blocked()) begin
      step(1'b0);
      guard++;
      if (guard > 50 * T_REFI) $fatal(1, "tb bug: the ahead limit is never reached");
    end
  endtask

  // Hold reset for two rising edges and release it just after the second one.
  task automatic do_reset(bit b);
    @(negedge clk);
    rst_n = 1'b0;
    busy  = b;
    repeat (2) @(posedge clk);
    #1;
    rst_n = 1'b1;
    model_reset();
  endtask

  task automatic begin_test(string name, bit b);
    cur = {name, "_", TAG};
    order.push_back(cur);
    do_reset(b);
  endtask

  function automatic void report();
    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
  endfunction

  initial begin
    int len, total;
    model_reset();

    begin_test("reset_state", 1'b1);
    run(1'b1, 3);                                    // nothing owed and no window: all outputs 0
    idle_until_ref();
    do_reset(1'b1);                                  // reset inside a blocked window
    run(1'b1, 2);
    run(1'b0, (MAX_AHEAD + 3) * T_REFI);             // refreshes done ahead...
    do_reset(1'b0);                                  // ...are forgotten: a REF goes out right away
    run(1'b0, T_RFC + 3);
    run(1'b1, (MAX_OWED - 1) * T_REFI + T_REFI / 2); // refreshes owed, timer in mid-interval
    do_reset(1'b1);
    run(1'b1, MAX_OWED * T_REFI + 3);                // count and timer restart: urgent exactly on time

    begin_test("idle_pulls_in_ahead", 1'b0);
    run(1'b0, (MAX_AHEAD + 4) * T_REFI);             // back to back up to the limit, then one per interval

    begin_test("busy_postpones", 1'b1);
    run(1'b1, (MAX_OWED - 1) * T_REFI + T_REFI - 2); // MAX_OWED - 1 owed, all postponed
    run(1'b0, 1);                                    // one idle cycle: a REF goes out at once
    run(1'b1, T_RFC + 2);
    for (int i = 0; i < 4 * T_REFI; i++) step(i % 2 == 0);   // busy toggles every cycle
    for (int i = 0; i < 3 * T_REFI; i++) step(i % 3 != 0);   // one idle cycle in three
    run(1'b1, 2 * T_REFI);
    run(1'b0, 2 * T_REFI);

    begin_test("urgent_at_max_owed", 1'b1);
    run(1'b1, (MAX_OWED + 4) * T_REFI + 2);          // first REF at MAX_OWED owed, then one per interval
    run(1'b0, (MAX_OWED + MAX_AHEAD) * T_RFC + T_REFI);

    begin_test("blocked_window_length", 1'b1);
    run(1'b1, 2 * T_REFI + 1);                       // owe refreshes while busy...
    run(1'b0, (MAX_AHEAD + 4) * T_RFC);              // ...then only the window spaces the REFs
    for (int k = 0; k < 3; k++) begin
      run(1'b1, 2 * T_REFI);
      idle_until_ref();
      run(1'b1, T_RFC - 1);                          // busy for exactly the window...
      step(1'b0);                                    // ...idle in the first cycle after it
    end
    for (int i = 0; i < 4 * T_REFI; i++) step(rnd(2) == 1);  // busy changes inside windows
    run(1'b1, (MAX_OWED + 2) * T_REFI);              // urgent REFs: windows while busy stays 1

    begin_test("catch_up_when_idle", 1'b1);
    run(1'b1, (MAX_OWED + 2) * T_REFI + T_REFI / 2); // at the limit
    run(1'b0, (MAX_OWED + MAX_AHEAD + 2) * T_RFC + T_REFI);  // the owed REFs go out back to back
    run(1'b1, (MAX_OWED / 2 + 1) * T_REFI);
    run(1'b0, 2 * T_RFC);                            // catch-up starts...
    run(1'b1, T_REFI);                               // ...pauses while busy...
    run(1'b0, (MAX_OWED + MAX_AHEAD + 2) * T_RFC + T_REFI);  // ...and resumes

    begin_test("tick_and_issue_same_edge", 1'b1);
    run(1'b1, T_REFI);                               // one refresh owed
    run_to_tick(1'b1);
    step(1'b0);                                      // a REF at the edge where the next one becomes due
    run(1'b1, MAX_OWED * T_REFI + 2);                // so the urgent REF comes one interval later
    run_to_tick(1'b1);
    step(1'b0);                                      // the same with MAX_OWED - 1 owed
    run(1'b1, T_REFI + T_RFC + 2);
    idle_to_limit();
    run_to_tick(1'b1);
    step(1'b1);                                      // one refresh due: -MAX_AHEAD + 1 owed
    run_to_tick(1'b1);
    step(1'b0);                                      // REF and due refresh at the same edge
    run(1'b0, T_RFC + 3);                            // one more REF after the window, then the limit
    run(1'b0, 2 * T_REFI);

    begin_test("random_busy", 1'b0);
    for (int i = 0; i < 1500; i++) step(rnd(2) == 1);        // short random patterns
    total = 0;
    while (total < 4000) begin                               // long bursts and gaps of random length
      len = 1 + rnd((MAX_OWED + 2) * T_REFI);
      run(1'b1, len);
      total += len;
      len = (rnd(2) == 1) ? 1 + rnd(T_RFC + 3) : 1 + rnd((MAX_OWED + MAX_AHEAD + 2) * T_RFC);
      run(1'b0, len);
      total += len;
    end
    for (int i = 0; i < 1500; i++) step(rnd(10) != 0);       // mostly busy
    for (int i = 0; i < 1000; i++) step(rnd(10) == 0);       // mostly idle

    done = 1'b1;
  end
endmodule

module tb;
  refresh_unit #(.T_REFI(20), .T_RFC(6), .MAX_OWED(8),  .MAX_AHEAD(8), .TAG("default"), .SEED(32'h1357_9bdf)) u_default ();
  refresh_unit #(.T_REFI(13), .T_RFC(4), .MAX_OWED(3),  .MAX_AHEAD(2), .TAG("small"),   .SEED(32'h2468_ace1)) u_small ();
  refresh_unit #(.T_REFI(33), .T_RFC(1), .MAX_OWED(17), .MAX_AHEAD(0), .TAG("corner"),  .SEED(32'h0bad_cafe)) u_corner ();

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    while (!(u_default.done && u_small.done && u_corner.done)) #10;
    u_default.report();
    u_small.report();
    u_corner.report();
    $display("DONE");
    $finish;
  end
endmodule
