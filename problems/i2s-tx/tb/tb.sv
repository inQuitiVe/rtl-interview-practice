// Hidden testbench for i2s_tx. Every test runs with (WIDTH, BCLK_DIV) = (16, 2), (8, 1) and (4, 3).
//
// Inputs change on falling edges of clk, and outputs are read in the middle of each cycle. Cycles are
// numbered from reset as in the statement: rst_n is released just after a rising edge, so cycle 0 is the
// cycle that ends at the first rising edge with rst_n = 1, and in_valid is 0 in cycle 0. A model of the
// statement gives the expected outputs of every cycle k: bclk = (k / BCLK_DIV) % 2; the slot is
// k / (2 * BCLK_DIV); ws and sd follow from the slot's place in its frame and the frame's sample; from
// cycle 1 on, in_ready is 1 exactly when the model's one-entry holding place is empty. The model takes a
// sample in at every edge where in_valid is 1 and the place is empty, and at the edge that starts slot 1
// of a frame it moves the waiting sample (if any) into the frame, or gives the frame zeros. A sample
// taken in at that same edge waits for the next frame.
//
// Each test checks what it is about: bclk_period checks bclk; ws_pattern checks ws; one_slot_delay checks
// sd; the flow-control tests check sd and in_ready, every cycle, against the model; reset_outputs checks
// everything, in reset and after it; sd_changes_only_on_falling_edge checks that sd keeps its value in
// every cycle that does not start a slot. random_stream decodes the line like a receiver: at every rising
// edge of bclk it takes the ws and sd of the cycle just before the edge, collects each channel from the
// slot after a ws change up to the slot of the next ws change (WIDTH slots), and compares every decoded
// frame with the model's; it also checks in_ready every cycle.
module tb_i2s_tx_checker #(
  parameter int          W    = 16,
  parameter int          D    = 2,
  parameter string       TAG  = "w16d2",
  parameter logic [31:0] SEED = 32'h0000_0001
) (
  output logic finished
);
  localparam int SLOT        = 2 * D;            // clk cycles per slot
  localparam int FS          = 2 * W;            // slots per frame
  localparam int FRAME       = SLOT * FS;        // clk cycles per frame
  localparam int RAND_FRAMES = 3200 / FRAME + 20;

  localparam logic [W-1:0] MSB = W'(1) << (W - 1);
  localparam logic [W-1:0] LSB = W'(1);
  localparam logic [W-1:0] ALT = W'(32'haaaa_aaaa);

  logic         clk = 1'b0;
  logic         rst_n = 1'b0;
  logic         in_valid = 1'b0;
  logic [W-1:0] in_left = '0;
  logic [W-1:0] in_right = '0;
  logic         in_ready, bclk, ws, sd;
  int           cycle = 0;

  i2s_tx #(.WIDTH(W), .BCLK_DIV(D)) dut (
    .clk(clk), .rst_n(rst_n), .in_valid(in_valid), .in_ready(in_ready),
    .in_left(in_left), .in_right(in_right), .bclk(bclk), .ws(ws), .sd(sd)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  // ---------------------------------------------------------------- reporting and random numbers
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

  function automatic logic [W-1:0] rand_word();
    return W'(next_rand());
  endfunction

  function automatic int rand_below(int n);
    return int'(next_rand() % 32'(n));
  endfunction

  // ---------------------------------------------------------------- model
  int           k;           // the current cycle, counted from reset
  bit           m_full;      // a sample is waiting in the holding place
  logic [W-1:0] m_wl, m_wr;  // the waiting sample
  logic [W-1:0] m_l, m_r;    // the sample of the frame on the line (in slot 0: the previous frame's)
  logic [W-1:0] fx_l [$];    // frames the receiver in random_stream should decode, in order
  logic [W-1:0] fx_r [$];
  bit           fx_data [$]; // 1: the frame carries a transferred sample; 0: an underrun

  function automatic int slot_in_frame();
    return (k / SLOT) % FS;
  endfunction

  function automatic string where();
    return $sformatf("frame_%0d_slot_%0d", (k / SLOT) / FS, slot_in_frame());
  endfunction

  function automatic logic exp_sd();
    int p;
    p = slot_in_frame();
    if (p == 0) return m_r[0];
    if (p <= W) return m_l[W-p];
    return m_r[2*W-p];
  endfunction

  // The rising edge that ends cycle k, with the inputs the DUT sampled there.
  function automatic void model_edge();
    bit was_full;
    was_full = m_full;
    k++;
    if (k % SLOT == 0 && slot_in_frame() == 1) begin  // slot 1 starts: the frame takes its sample
      if (was_full) begin
        m_l    = m_wl;
        m_r    = m_wr;
        m_full = 1'b0;
      end else begin
        m_l = '0;
        m_r = '0;
      end
      fx_l.push_back(m_l);
      fx_r.push_back(m_r);
      fx_data.push_back(was_full);
    end
    if (in_valid && !was_full) begin
      m_wl   = in_left;
      m_wr   = in_right;
      m_full = 1'b1;
    end
  endfunction

  // ---------------------------------------------------------------- receiver for random_stream
  bit           dec_started;  // the first slot after reset has been decoded
  logic         dec_ws;       // ws of the channel being collected
  logic [W-1:0] dec_word;
  logic [W-1:0] dec_left;
  int           dec_n;        // slots since the last ws change
  int           dec_frames;   // frames decoded

  function automatic void frame_decoded(logic [W-1:0] l, logic [W-1:0] r);
    logic [W-1:0] el, er;
    if (fx_l.size() == 0) begin
      flag("no_frame_yet", $sformatf("frame_%0d", dec_frames));
      return;
    end
    el = fx_l.pop_front();
    er = fx_r.pop_front();
    void'(fx_data.pop_front());
    if (l !== el || r !== er)
      flag($sformatf("frame_%0d:left_0x%0h_right_0x%0h", dec_frames, el, er), $sformatf("left_0x%0h_right_0x%0h", l, r));
    dec_frames++;
  endfunction

  // One slot, as a receiver sees it at the rising edge of bclk.
  function automatic void decode_slot(logic w, logic d);
    if (!dec_started) begin  // the first slot after reset: ws = 0 and sd = 0
      dec_started = 1'b1;
      if (w !== 1'b0 || d !== 1'b0) flag("first_slot_ws:0_sd:0", $sformatf("ws:%b_sd:%b", w, d));
      dec_ws   = 1'b0;
      dec_n    = 0;
      dec_word = '0;
      return;
    end
    dec_word = {dec_word[W-2:0], d};
    if (w !== dec_ws) begin  // the slot of a ws change carries the LSB of the channel that ended
      if (dec_n != W - 1) flag($sformatf("%0d_slots_with_ws:%b", W, dec_ws), $sformatf("%0d_slots", dec_n + 1));
      if (dec_ws === 1'b0) dec_left = dec_word;
      else frame_decoded(dec_left, dec_word);
      dec_ws   = w;
      dec_n    = 0;
      dec_word = '0;
    end else begin
      dec_n++;
    end
  endfunction

  // Every frame that carried a sample must have been decoded by the end of random_stream.
  function automatic void end_decode();
    while (fx_data.size() > 0) begin
      if (fx_data[0]) flag($sformatf("frame_%0d_decoded", dec_frames), "not_sent");
      void'(fx_l.pop_front());
      void'(fx_r.pop_front());
      void'(fx_data.pop_front());
      dec_frames++;
    end
  endfunction

  // ---------------------------------------------------------------- per-cycle checks
  bit   chk_bclk, chk_ws, chk_sd, chk_ready, chk_hold, chk_decode;
  logic last_bclk, last_ws, last_sd;  // the outputs in the previous cycle

  function automatic void check_cycle();
    logic eb, ew, es;
    eb = ((k / D) % 2) == 1;
    ew = slot_in_frame() >= W;
    es = exp_sd();
    if (chk_bclk && bclk !== eb)
      flag($sformatf("bclk:%b_in_cycle_%0d_after_reset", eb, k), $sformatf("bclk:%b", bclk));
    if (chk_ws && ws !== ew)
      flag($sformatf("ws:%b_in_%s", ew, where()), $sformatf("ws:%b", ws));
    if (chk_sd && sd !== es)
      flag($sformatf("sd:%b_in_%s", es, where()), $sformatf("sd:%b", sd));
    if (chk_ready && k >= 1 && in_ready !== !m_full)
      flag($sformatf("in_ready:%b", !m_full), $sformatf("in_ready:%b", in_ready));
    if (chk_hold && k % SLOT != 0 && sd !== last_sd)
      flag($sformatf("sd:%b_held_through_%s", last_sd, where()), $sformatf("sd:%b", sd));
    if (chk_decode && k >= 1 && last_bclk === 1'b0 && bclk === 1'b1) decode_slot(last_ws, last_sd);
    last_bclk = bclk;
    last_ws   = ws;
    last_sd   = sd;
  endfunction

  // ---------------------------------------------------------------- stimulus
  // One clock cycle: check this cycle's outputs, drive the inputs, step the model at the edge that ends it.
  task automatic cyc(bit v, logic [W-1:0] l, logic [W-1:0] r);
    @(negedge clk);
    check_cycle();
    in_valid = (k == 0) ? 1'b0 : v;
    in_left  = l;
    in_right = r;
    @(posedge clk);
    model_edge();
  endtask

  task automatic idle(int n);
    repeat (n) cyc(1'b0, rand_word(), rand_word());
  endtask

  task automatic idle_until(int kk);
    while (k < kk) idle(1);
  endtask

  // Offer (l, r) and hold it steady until it is transferred.
  task automatic send(logic [W-1:0] l, logic [W-1:0] r);
    bit moved;
    do begin
      moved = (k >= 1) && !m_full;
      cyc(1'b1, l, r);
    end while (!moved);
  endtask

  // Until a sample is transferred, in_valid is 1 in pct percent of the cycles and the data changes every cycle.
  task automatic send_changing(int pct);
    bit v, moved;
    do begin
      v     = rand_below(100) < pct;
      moved = v && (k >= 1) && !m_full;
      cyc(v, rand_word(), rand_word());
    end while (!moved);
  endtask

  task automatic traffic(int n, int pct);
    repeat (n) cyc(rand_below(100) < pct, rand_word(), rand_word());
  endtask

  // The cycle that starts with the edge at which frame f takes its sample (slot 1 of the frame).
  function automatic int take_cycle(int f);
    return (f * FS + 1) * SLOT;
  endfunction

  // Reset from a falling edge for two rising edges, check the outputs, and release rst_n just after a
  // rising edge: the cycle that follows is cycle 0.
  task automatic do_reset();
    @(negedge clk);
    rst_n    = 1'b0;
    in_valid = 1'b0;
    repeat (2) @(posedge clk);
    #1;
    if (bclk !== 1'b0 || ws !== 1'b0 || sd !== 1'b0)
      flag("bclk:0_ws:0_sd:0_in_reset", $sformatf("bclk:%b_ws:%b_sd:%b", bclk, ws, sd));
    rst_n  = 1'b1;
    k      = 0;
    m_full = 1'b0;
    m_l    = '0;
    m_r    = '0;
    fx_l.delete();
    fx_r.delete();
    fx_data.delete();
    dec_started = 1'b0;
    dec_frames  = 0;
  endtask

  task automatic begin_test(string name);
    cur = {TAG, "_", name};
    order.push_back(cur);
    chk_bclk   = 1'b0;
    chk_ws     = 1'b0;
    chk_sd     = 1'b0;
    chk_ready  = 1'b0;
    chk_hold   = 1'b0;
    chk_decode = 1'b0;
    do_reset();
  endtask

  // ---------------------------------------------------------------- tests
  initial begin
    finished = 1'b0;

    begin_test("reset_outputs");
    chk_bclk  = 1'b1;
    chk_ws    = 1'b1;
    chk_sd    = 1'b1;
    chk_ready = 1'b1;
    idle(3);
    send('1, '1);
    send('1, '1);              // waits in the holding place
    idle(SLOT * W);            // into the right half, with ones on the line and the place full
    do_reset();                // reset in the middle of all that
    idle(2 * FRAME + SLOT);    // everything starts over: neither sample is sent, the place is empty

    begin_test("bclk_period");
    chk_bclk = 1'b1;
    traffic(3 * FRAME, 50);

    begin_test("ws_pattern");
    chk_ws = 1'b1;
    traffic(3 * FRAME + SLOT, 50);

    begin_test("one_slot_delay");
    chk_sd = 1'b1;
    send(MSB, LSB);            // left MSB in slot 1; right LSB in slot 0 of the next frame
    send(LSB, MSB);            // left LSB in the first slot with ws = 1
    send(ALT, ~ALT);
    send(rand_word(), rand_word());
    idle(2 * FRAME);

    begin_test("single_sample");
    chk_sd    = 1'b1;
    chk_ready = 1'b1;
    idle(3 * SLOT + 1);
    send(rand_word(), rand_word());
    idle(3 * FRAME);

    begin_test("continuous_stream");
    chk_sd    = 1'b1;
    chk_ready = 1'b1;
    while (k < 8 * FRAME) send(rand_word(), rand_word());  // in_valid stays 1
    idle(2 * FRAME);

    begin_test("underrun_sends_zero");
    chk_sd    = 1'b1;
    chk_ready = 1'b1;
    send(rand_word(), rand_word());
    idle_until(take_cycle(3) - 1);         // the frames in between have no sample
    cyc(1'b1, rand_word(), rand_word());   // transferred at the edge that takes frame 3's sample: too late for it
    send(rand_word(), rand_word());        // waits until that sample goes into frame 4
    idle_until(take_cycle(7) - 2);         // frame 6 has no sample
    cyc(1'b1, rand_word(), rand_word());   // transferred one edge before frame 7 takes its sample: in time
    idle(2 * FRAME);

    begin_test("in_ready_holding");
    chk_sd    = 1'b1;
    chk_ready = 1'b1;
    send(rand_word(), rand_word());
    send(rand_word(), rand_word());        // offered while the place is full: it waits
    send(rand_word(), rand_word());
    repeat (3) send_changing(70);          // while the place is full, in_valid and the data keep changing
    idle(2 * FRAME + SLOT);

    begin_test("sd_changes_only_on_falling_edge");
    chk_hold = 1'b1;
    send(ALT, ~ALT);
    send(~ALT, ALT);
    while (k < 4 * FRAME) send(rand_word(), rand_word());
    idle(FRAME);

    begin_test("random_stream");
    chk_decode = 1'b1;
    chk_ready  = 1'b1;
    for (int f = 0; f < RAND_FRAMES; f++) begin
      int pct;
      case (rand_below(5))
        0:       pct = 0;    // no sample: an underrun once the place is empty
        1:       pct = 1;
        2:       pct = 4;
        3:       pct = 30;
        default: pct = 100;  // the place stays full
      endcase
      traffic(FRAME, pct);
    end
    idle(2 * FRAME + 2 * SLOT);
    end_decode();

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic f1, f2, f3;

  tb_i2s_tx_checker #(.W(16), .D(2), .TAG("w16d2"), .SEED(32'h6b1d_93a5)) c1 (.finished(f1));
  tb_i2s_tx_checker #(.W(8),  .D(1), .TAG("w8d1"),  .SEED(32'h2f47_c0e9)) c2 (.finished(f2));
  tb_i2s_tx_checker #(.W(4),  .D(3), .TAG("w4d3"),  .SEED(32'hd5a8_1e63)) c3 (.finished(f3));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f1 === 1'b1 && f2 === 1'b1 && f3 === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
