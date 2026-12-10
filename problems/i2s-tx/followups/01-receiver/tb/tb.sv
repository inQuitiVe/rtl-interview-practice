// Hidden testbench for i2s_rx. Every test runs with WIDTH = 16 and WIDTH = 5.
//
// clk has a period of 100 time units. A model I2S master drives bclk, ws and sd in absolute time, never
// within 3 units of a rising edge of clk, in the format of the main problem. Every bclk phase lasts a
// random time of at least 4 clk cycles, so phases have uneven lengths that keep changing; ws and sd change
// at a random time within one clk cycle after each falling edge of bclk. The line runs all the time, also
// during reset. Reset is asserted in the middle of a bclk low phase, never near the end of a frame; while
// it is held the line jumps two slots before the chosen first slot, and rst_n is released in the middle of
// that slot's low phase, which lasts 12 clk cycles: 6 cycles after the falling edge and 6 before the
// rising edge. So it is clear which rising edge of bclk is the first one after reset.
//
// The tb follows the line as the prompt says the receiver sees it: every rising edge of bclk after the
// release of reset is a slot; a frame counts when ws was 1 at one of those slots and 0 at the next. When a
// counted frame ends (at the next slot in which ws falls, which carries its right LSB), the tb expects
// one out_valid pulse with the frame's samples, starting at a rising edge of clk after that rising edge
// of bclk and at most 6 clk cycles after it. Just after every rising edge of clk a monitor checks
// out_valid: a pulse must be in the next expected window, with out_left and out_right equal to the
// frame's samples; every window must get its pulse; at every other edge out_valid is 0. A pulse two cycles
// long counts as two pulses, so its second cycle fails. out_valid must also be 0 at the end of every reset.
module tb_i2s_rx_checker #(
  parameter int          W    = 16,
  parameter string       TAG  = "w16",
  parameter logic [31:0] SEED = 32'h0000_0001
) (
  output logic finished
);
  localparam int     FS         = 2 * W;          // slots per frame
  localparam longint TCLK       = 100;
  localparam longint PMIN       = 4 * TCLK + 10;  // shortest bclk phase; off_edge() may take up to 7 off it
  localparam longint PMAX       = 10 * TCLK;      // longest phase, except in random_stream
  localparam longint DLY        = TCLK - 10;      // ws and sd change at most this (+7) after a falling edge
  localparam longint LAT        = 6 * TCLK;       // out_valid starts at most this long after the bclk edge
  localparam longint RLOW       = 12 * TCLK;      // the low phase in whose middle reset is released
  localparam int     RAND_SLOTS = (W >= 16) ? 25 * FS : 60 * FS;

  localparam logic [W-1:0] MSB = W'(1) << (W - 1);
  localparam logic [W-1:0] LSB = W'(1);
  localparam logic [W-1:0] ALT = W'(32'haaaa_aaaa);

  logic         clk = 1'b0;
  logic         rst_n = 1'b0;
  logic         bclk = 1'b0;
  logic         ws = 1'b0;
  logic         sd = 1'b0;
  logic         out_valid;
  logic [W-1:0] out_left, out_right;
  int           cycle = 0;

  i2s_rx #(.WIDTH(W)) dut (
    .clk(clk), .rst_n(rst_n), .bclk(bclk), .ws(ws), .sd(sd),
    .out_valid(out_valid), .out_left(out_left), .out_right(out_right)
  );

  always #(TCLK / 2) clk = ~clk;  // rising edges at 50, 150, 250, ...
  always @(posedge clk) cycle <= cycle + 1;

  // ---------------------------------------------------------------- reporting, random numbers, time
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

  function automatic longint rand_phase();
    return rand_range(PMIN, PMAX);
  endfunction

  // random_stream: a quarter of the phases as short as allowed, the others up to 16 cycles.
  function automatic longint wide_phase();
    if (rand_range(0, 3) == 0) return PMIN;
    return rand_range(PMIN, 16 * TCLK);
  endfunction

  function automatic longint rand_dly();
    return rand_range(0, DLY);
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

  task automatic wait_until(longint t);
    if (t > longint'($time)) #(t - longint'($time));
  endtask

  // ---------------------------------------------------------------- expected pulses and monitor
  logic [W-1:0] ex_l  [$];
  logic [W-1:0] ex_r  [$];
  longint       ex_lo [$];  // the rising edge of bclk that carries the right LSB: the pulse starts after it
  longint       ex_hi [$];  // ... and at the latest here
  bit           mon_on = 1'b0;

  function automatic void expect_frame(logic [W-1:0] l, logic [W-1:0] r, longint t);
    ex_l.push_back(l);
    ex_r.push_back(r);
    ex_lo.push_back(t);
    ex_hi.push_back(t + LAT);
  endfunction

  function automatic void drop_expected();
    void'(ex_l.pop_front());
    void'(ex_r.pop_front());
    void'(ex_lo.pop_front());
    void'(ex_hi.pop_front());
  endfunction

  function automatic string window_str();
    return $sformatf("out_valid:1_in_cycles_%0d_to_%0d", first_edge(ex_lo[0] + 1), last_edge(ex_hi[0]));
  endfunction

  // Checks the outputs set by the rising edge of clk at time p.
  function automatic void monitor(longint p);
    while (ex_lo.size() > 0 && ex_hi[0] < p) begin  // windows that closed without their pulse
      flag(window_str(), "no_pulse");
      drop_expected();
    end
    if (out_valid === 1'b0) return;
    if (ex_lo.size() == 0) begin
      flag("out_valid:0", $sformatf("out_valid:%b", out_valid));
      return;
    end
    if (p <= ex_lo[0]) begin
      flag($sformatf("out_valid:0_until_cycle_%0d", first_edge(ex_lo[0] + 1)), $sformatf("out_valid:%b", out_valid));
      return;
    end
    if (out_left !== ex_l[0] || out_right !== ex_r[0])
      flag($sformatf("out_left:0x%0h_out_right:0x%0h", ex_l[0], ex_r[0]),
           $sformatf("out_left:0x%0h_out_right:0x%0h", out_left, out_right));
    drop_expected();
  endfunction

  always @(posedge clk) begin
    longint p;
    p = longint'($time);
    #1;
    if (mon_on) monitor(p);
  end

  // ---------------------------------------------------------------- the receiver's view of the line
  bit   rx_live = 1'b0;    // reset is released: rising edges of bclk are slots
  bit   rx_prev = 1'b0;    // a slot has been seen since reset
  logic rx_ws = 1'b0;      // ws in that slot
  bit   rx_counts = 1'b0;  // the frame in progress started at a ws fall seen since reset

  // ---------------------------------------------------------------- the I2S master
  typedef enum int {ACT_NONE, ACT_ASSERT, ACT_RELEASE} act_t;

  int           gpos = 0;       // place in its frame of the next slot
  logic [W-1:0] g_l = '0;       // the frame being sent (in slot 0, still the previous frame)
  logic [W-1:0] g_r = '0;
  logic [W-1:0] pat_l [$];      // samples for the next frames; random ones when empty
  logic [W-1:0] pat_r [$];
  longint       t_fall = 1000;  // time of the next falling edge of bclk

  function automatic void see_slot(logic w, longint tr);
    if (!rx_live) return;
    if (rx_prev && rx_ws === 1'b1 && w === 1'b0) begin  // ws fell: this slot ends a frame and starts the next
      if (rx_counts) expect_frame(g_l, g_r, tr);
      rx_counts = 1'b1;
    end
    rx_ws   = w;
    rx_prev = 1'b1;
  endfunction

  function automatic void assert_rst();
    rst_n     = 1'b0;
    mon_on    = 1'b0;
    rx_live   = 1'b0;
    rx_prev   = 1'b0;
    rx_counts = 1'b0;
    while (ex_lo.size() > 0) begin  // never expected: resets come long after the last window closed
      flag(window_str(), "no_pulse_before_reset");
      drop_expected();
    end
  endfunction

  function automatic void release_rst();
    if (out_valid !== 1'b0) flag("out_valid:0_in_reset", $sformatf("out_valid:%b", out_valid));
    rst_n   = 1'b1;
    rx_live = 1'b1;
    mon_on  = 1'b1;
  endfunction

  // One slot: bclk falls at t_fall, ws and sd change dly later, bclk rises after `low` and falls again
  // `high` later (the start of the next slot). `act` asserts or releases reset in the middle of `low`.
  task automatic slot(longint low, longint high, longint dly, act_t act = ACT_NONE);
    int     p;
    logic   w, d;
    longint tf, tr;
    p = gpos;
    if (p == 1) begin  // a new frame: its left MSB goes out in this slot
      if (pat_l.size() > 0) begin
        g_l = pat_l.pop_front();
        g_r = pat_r.pop_front();
      end else begin
        g_l = W'(next_rand());
        g_r = W'(next_rand());
      end
    end
    w = (p >= W);
    if (p == 0)      d = g_r[0];
    else if (p <= W) d = g_l[W-p];
    else             d = g_r[2*W-p];
    tf = t_fall;
    wait_until(tf);
    bclk = 1'b0;
    wait_until(off_edge(tf + dly));
    ws = w;
    sd = d;
    if (act != ACT_NONE) begin
      wait_until(off_edge(tf + low / 2));
      if (act == ACT_ASSERT) assert_rst();
      else release_rst();
    end
    tr = off_edge(tf + low);
    wait_until(tr);
    bclk = 1'b1;
    see_slot(w, tr);
    t_fall = off_edge(tr + high);
    gpos   = (p + 1) % FS;
  endtask

  task automatic run(int n);
    repeat (n) slot(rand_phase(), rand_phase(), rand_dly());
  endtask

  // Run on until every expected pulse has been checked, and stop where a reset can come: before slot 3
  // of a frame, long after the last pulse window.
  task automatic settle();
    while (ex_lo.size() > 0 || gpos != 3) run(1);
  endtask

  // Reset in the middle of the next slot's low phase; while it is held, the line jumps to two slots
  // before `start`; reset is released in the middle of slot `start`'s long low phase, so `start` is
  // the first slot the receiver sees.
  task automatic restart(int start);
    slot(rand_phase(), rand_phase(), rand_dly(), ACT_ASSERT);
    gpos = (start + FS - 2) % FS;
    run(2);
    slot(RLOW, rand_phase(), rand_dly(), ACT_RELEASE);
  endtask

  task automatic begin_test(string name, int start);
    cur = {TAG, "_", name};
    order.push_back(cur);
    pat_l.delete();
    pat_r.delete();
    restart(start);
  endtask

  task automatic send_pattern(logic [W-1:0] l, logic [W-1:0] r);
    pat_l.push_back(l);
    pat_r.push_back(r);
  endtask

  // ---------------------------------------------------------------- tests
  initial begin
    finished = 1'b0;

    begin_test("reset_state", W / 2);      // released in the middle of a left half: that frame is dropped
    run(2 * FS);
    settle();

    begin_test("partial_frame_dropped", FS - 1);  // first slot seen: the last of a right half, so the next frame counts
    run(FS + 2);
    settle();
    restart(0);                            // first slot seen already has ws = 0: no ws fall seen, frame dropped
    run(2 * FS + 2);
    settle();
    restart(W);                            // first slot seen: the first of a right half (it carries a left LSB)
    run(FS + 2);
    settle();
    restart(1);                            // first slot seen carries a left MSB
    run(2 * FS);
    settle();

    begin_test("fixed_patterns", FS - 1);
    send_pattern(MSB, LSB);
    send_pattern(LSB, MSB);
    send_pattern(ALT, ~ALT);
    send_pattern('1, '0);
    send_pattern('0, '1);
    send_pattern(~ALT, ALT);
    run(6 * FS + 1);
    settle();

    begin_test("min_phase_bclk", FS - 1);  // every phase as short as allowed; ws and sd change as late as allowed
    repeat (3 * FS + 1) slot(PMIN, PMIN, DLY);
    settle();

    begin_test("reset_mid_stream", FS - 1);
    run(2 * FS);
    while (gpos != W + W / 2) run(1);      // into the right half of a frame whose left half was received
    restart(W / 2);                        // that frame is never complete; the next one after reset is also partial
    run(2 * FS + 2);
    settle();

    begin_test("random_stream", int'(rand_range(0, FS - 1)));
    repeat (RAND_SLOTS) slot(wide_phase(), wide_phase(), rand_dly());
    settle();

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic f16, f5;

  tb_i2s_rx_checker #(.W(16), .TAG("w16"), .SEED(32'h4c7e_19b3)) c16 (.finished(f16));
  tb_i2s_rx_checker #(.W(5),  .TAG("w5"),  .SEED(32'ha3f0_5d27)) c5  (.finished(f5));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f16 === 1'b1 && f5 === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
