// Hidden testbench for uart_rx (DATA_SZ = 8). Every test runs with CLKS_PER_BIT = 16, 8 and 13.
//
// clk has a period of 100 time units. A model transmitter drives sig in absolute time, never within
// 3 units of a rising edge of clk. Each frame is timed from its own falling edge t0: the change of
// sig at the start of bit k (k = 1 .. DATA_SZ + 1) and at the end of the stop bit comes at
// t0 + k bit times, moved earlier or later by a random amount of less than CLKS_PER_BIT/8 cycles, as
// the prompt allows. So the line is stable over the middle three quarters of every bit, and a design
// that samples anywhere near the middle reads the right value. Glitches on the idle line are 0s
// shorter than a quarter of a bit time.
//
// For every frame the transmitter queues the pulse it expects (done with the data, or err) and the
// window the prompt allows for the rising edge that starts it: from t0 + (DATA_SZ + 1.5) bit times
// (the middle of the stop bit) to t0 + (DATA_SZ + 2) bit times (its end). Just after every rising
// edge a monitor checks done and err: a pulse must be the next expected one, of the right kind and
// inside its window, with out equal to the data when it is done; every window must get its pulse;
// at every other edge done and err are 0. A pulse two cycles long counts as two pulses, so its second
// cycle fails.
module tb_uart_checker #(
  parameter int          CPB  = 16,
  parameter string       TAG  = "c16",
  parameter logic [31:0] SEED = 32'h7a3e0001
) (
  output logic finished
);
  localparam int     N     = 8;
  localparam longint TCLK  = 100;
  localparam longint TBIT  = CPB * TCLK;
  localparam longint JIT   = TBIT / 8 - 8;  // jitter is drawn from [-JIT, JIT]; off_edge() may add 7 more
  localparam longint GLMAX = TBIT / 4 - 8;  // glitch lengths are at most this, plus up to 7 from off_edge()

  logic         clk = 1'b0;
  logic         rst_n = 1'b0;
  logic         sig = 1'b1;
  logic         done, err;
  logic [N-1:0] out;
  int           cycle = 0;

  uart_rx #(.DATA_SZ(N), .CLKS_PER_BIT(CPB)) dut (
    .clk(clk), .rst_n(rst_n), .sig(sig), .done(done), .out(out), .err(err)
  );

  always #(TCLK / 2) clk = ~clk;  // rising edges at 50, 150, 250, ...
  always @(posedge clk) cycle <= cycle + 1;

  string       cur;
  string       order [$];
  string       first_fail [string];
  logic [31:0] rng = SEED;  // own generator, so runs are reproducible

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  function automatic logic [31:0] next_rand();
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return rng;
  endfunction

  function automatic longint rand_range(longint lo, longint hi);
    logic [31:0] r;
    r = next_rand() % 32'(hi - lo + 1);
    return lo + longint'(r);
  endfunction

  function automatic longint jitter();
    return rand_range(-JIT, JIT);
  endfunction

  // Moves a time that falls within 3 units of a rising edge of clk 7 units later.
  function automatic longint off_edge(longint t);
    longint m;
    m = t % TCLK;
    if (m >= TCLK / 2 - 3 && m <= TCLK / 2 + 3) return t + 7;
    return t;
  endfunction

  // Number of the first rising edge at or after t, and of the last one at or before t; the same
  // numbering as `cycle` just after that edge.
  function automatic longint first_edge(longint t);
    return (t - TCLK / 2 + TCLK - 1) / TCLK + 1;
  endfunction

  function automatic longint last_edge(longint t);
    return (t - TCLK / 2) / TCLK + 1;
  endfunction

  // ---------------------------------------------------------------- expected pulses and monitor
  bit           ex_err  [$];
  logic [N-1:0] ex_data [$];
  longint       ex_lo   [$];
  longint       ex_hi   [$];
  bit           mon_on = 1'b0;

  function automatic void expect_pulse(bit is_err, logic [N-1:0] data, longint t0);
    ex_err.push_back(is_err);
    ex_data.push_back(data);
    ex_lo.push_back(t0 + (2 * longint'(N) + 3) * TBIT / 2);
    ex_hi.push_back(t0 + (longint'(N) + 2) * TBIT);
  endfunction

  function automatic void drop_expected();
    void'(ex_err.pop_front());
    void'(ex_data.pop_front());
    void'(ex_lo.pop_front());
    void'(ex_hi.pop_front());
  endfunction

  function automatic string window_str();
    string kind;
    if (ex_err[0]) kind = "err";
    else kind = "done";
    return $sformatf("%s:1_in_cycles_%0d_to_%0d", kind, first_edge(ex_lo[0]), last_edge(ex_hi[0]));
  endfunction

  function automatic string pulse_str();
    return $sformatf("done:%b_err:%b", done, err);
  endfunction

  // Checks the outputs set by the rising edge at time p.
  function automatic void monitor(longint p);
    bit pulse;
    pulse = (done !== 1'b0) || (err !== 1'b0);
    while (ex_lo.size() > 0 && ex_hi[0] < p) begin  // windows that closed without their pulse
      flag(window_str(), pulse ? pulse_str() : "no_pulse");
      drop_expected();
    end
    if (!pulse) return;
    if (ex_lo.size() == 0) begin
      flag("done:0_err:0", pulse_str());
      return;
    end
    if (p < ex_lo[0]) begin
      flag($sformatf("done:0_err:0_until_cycle_%0d", first_edge(ex_lo[0])), pulse_str());
      return;
    end
    if (ex_err[0]) begin
      if (err !== 1'b1 || done !== 1'b0) flag("done:0_err:1", pulse_str());
    end else if (done !== 1'b1 || err !== 1'b0) begin
      flag("done:1_err:0", pulse_str());
    end else if (out !== ex_data[0]) begin
      flag($sformatf("out:0x%02h", ex_data[0]), $sformatf("out:0x%02h", out));
    end
    drop_expected();
  endfunction

  always @(posedge clk) begin
    longint p;
    p = longint'($time);
    #1;
    if (mon_on) monitor(p);
  end

  // ---------------------------------------------------------------- transmitter
  longint t_free;  // ideal time from which the line is free for the next frame or glitch

  task automatic line_at(longint t, logic v);
    if (t > longint'($time)) #(t - longint'($time));
    sig = v;
  endtask

  // One frame whose falling edge comes at `start` (moved off any clock edge). A stop bit of 0 is a
  // framing error; the line then goes back to 1 at the end of the stop bit and stays there for at
  // least a bit before anything else is sent.
  task automatic frame_at(longint start, logic [N-1:0] data, logic stop_bit);
    longint t0;
    logic   prev, v;
    t0 = off_edge(start);
    expect_pulse(!stop_bit, data, t0);
    line_at(t0, 1'b0);
    prev = 1'b0;
    for (int k = 1; k <= N + 1; k++) begin
      v = (k <= N) ? data[k-1] : stop_bit;
      if (v != prev) line_at(off_edge(t0 + longint'(k) * TBIT + jitter()), v);
      prev = v;
    end
    t_free = t0 + (longint'(N) + 2) * TBIT;
    if (!stop_bit) begin
      line_at(off_edge(t_free + jitter()), 1'b1);
      t_free += TBIT;
    end
  endtask

  // The next frame starts right where the last stop bit ends (give or take the jitter).
  task automatic frame_b2b(logic [N-1:0] data, logic stop_bit = 1'b1);
    frame_at(t_free + jitter(), data, stop_bit);
  endtask

  // The next frame starts after an idle gap of `gap` time units (plus a random fraction of a cycle).
  task automatic frame_after(longint gap, logic [N-1:0] data, logic stop_bit = 1'b1);
    frame_at(t_free + gap + rand_range(0, TCLK - 1), data, stop_bit);
  endtask

  // A 0 of `len` time units on the idle line, starting `gap` after the line became free.
  task automatic glitch_after(longint gap, longint len);
    longint tg;
    tg = off_edge(t_free + gap + rand_range(0, TCLK - 1));
    line_at(tg, 1'b0);
    line_at(off_edge(tg + len), 1'b1);
    t_free = tg + TBIT + TBIT / 2;  // a receiver that checks near the middle of the start bit is idle again
  endtask

  // The line falls and stays at 0 for `bits` bit times (a break): one framing error only.
  task automatic break_at(longint start, int bits);
    longint t0;
    t0 = off_edge(start);
    expect_pulse(1'b1, '0, t0);
    line_at(t0, 1'b0);
    line_at(off_edge(t0 + longint'(bits) * TBIT + jitter()), 1'b1);
    t_free = t0 + (longint'(bits) + 1) * TBIT;
  endtask

  // ---------------------------------------------------------------- tests
  task automatic begin_test(string name);
    cur = {TAG, "_", name};
    order.push_back(cur);
    @(negedge clk);
    mon_on = 1'b0;
    rst_n  = 1'b0;
    sig    = 1'b1;
    ex_err.delete();
    ex_data.delete();
    ex_lo.delete();
    ex_hi.delete();
    repeat (4) @(posedge clk);
    #1;
    if (done !== 1'b0 || err !== 1'b0) flag("done:0_err:0", pulse_str());
    @(negedge clk);
    rst_n  = 1'b1;
    mon_on = 1'b1;
    t_free = longint'($time) + TBIT;  // the line stays idle for a bit after reset
  endtask

  // Idle until every window has closed, then check that none is left without its pulse.
  task automatic end_test();
    line_at(t_free + 2 * TBIT, 1'b1);
    @(posedge clk);
    #2;
    while (ex_lo.size() > 0) begin
      flag(window_str(), "no_pulse");
      drop_expected();
    end
    mon_on = 1'b0;
  endtask

  initial begin
    finished = 1'b0;

    begin_test("reset_state");
    t_free += 6 * TBIT;  // the line idles: no done, no err
    end_test();

    begin_test("single_frame");
    frame_after(0, 8'hb1, 1'b1);  // reads differently in reverse bit order
    frame_after(TBIT, 8'h01, 1'b1);
    frame_after(2 * TBIT, 8'h80, 1'b1);
    frame_after(TBIT / 2, 8'h4e, 1'b1);
    end_test();

    begin_test("back_to_back_frames");
    frame_after(0, 8'hb1, 1'b1);
    frame_b2b(8'h00);
    frame_b2b(8'hff);
    frame_b2b(8'h01);
    frame_b2b(8'h80);
    frame_b2b(8'h55);
    frame_b2b(8'haa);
    frame_b2b(8'h4e);
    frame_b2b(N'(next_rand()));
    frame_b2b(N'(next_rand()));
    end_test();

    begin_test("glitch_rejected");
    glitch_after(0, 40);             // shorter than a clock cycle: may not be seen at all
    glitch_after(0, 150);            // always reaches the synchronizer
    glitch_after(0, GLMAX);          // just under a quarter of a bit
    frame_after(0, 8'hb1, 1'b1);     // a frame after the glitches is received
    glitch_after(TBIT / 2, GLMAX);   // a glitch soon after a stop bit
    frame_after(0, 8'h4e, 1'b1);
    glitch_after(TCLK, GLMAX / 2);
    end_test();

    begin_test("framing_error");
    frame_after(0, 8'h4e, 1'b0);     // last data bit 0: the line stays low through the stop bit
    frame_after(0, 8'hb1, 1'b1);     // the next frame, one bit after the line is back at 1
    frame_after(TBIT, 8'h81, 1'b0);  // last data bit 1: the line falls again for the stop bit
    frame_after(TBIT / 3, 8'h35, 1'b1);
    frame_b2b(8'hc3, 1'b0);          // a bad stop bit right after a good frame
    frame_after(0, 8'h00, 1'b1);
    frame_after(2 * TBIT, 8'h00, 1'b0);
    frame_after(0, 8'hff, 1'b1);
    end_test();

    begin_test("line_held_low");
    break_at(t_free + rand_range(0, TCLK - 1), 3 * (N + 2));  // one err, none while the line stays low
    frame_after(0, 8'hb1, 1'b1);                              // then frames are received again
    break_at(t_free + jitter(), 5 * (N + 2));                  // a break right after a stop bit
    frame_after(TBIT, 8'h4e, 1'b1);
    end_test();

    begin_test("random_frames");
    for (int i = 0; i < 150; i++) begin
      longint kind, gap;
      kind = rand_range(0, 99);
      gap  = rand_range(0, 2 * TBIT);
      if (kind < 8) glitch_after(gap, rand_range(TCLK / 2, GLMAX));
      else if (kind < 11) break_at(t_free + gap, int'(rand_range(longint'(N) + 2, 3 * (longint'(N) + 2))));
      else if (kind < 20) frame_after(gap, N'(next_rand()), 1'b0);
      else if (kind < 55) frame_b2b(N'(next_rand()));
      else frame_after(gap, N'(next_rand()), 1'b1);
    end
    end_test();

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic f16, f8, f13;

  tb_uart_checker #(.CPB(16), .TAG("c16"), .SEED(32'h3c9a51e7)) c16 (.finished(f16));
  tb_uart_checker #(.CPB(8),  .TAG("c8"),  .SEED(32'h91b2d40f)) c8  (.finished(f8));
  tb_uart_checker #(.CPB(13), .TAG("c13"), .SEED(32'h5e04c3a9)) c13 (.finished(f13));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f16 === 1'b1 && f8 === 1'b1 && f13 === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
