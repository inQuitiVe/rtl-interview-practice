// Hidden testbench for spi_master_modes. Every test runs in all four (CPOL, CPHA) modes, each with
// (WIDTH, CLK_DIV) = (8, 2) and (12, 1).
//
// start and tx_data change on falling edges of clk; tx_data takes a new random value in every cycle
// that does not start a transfer, so the design must capture it. Just after every rising edge a
// monitor steps a model of the exact frame timeline in the prompt and compares the outputs with it.
// Then a model slave reacts to the cs_n and sclk it has just seen, as the prompt describes:
//   CPHA = 0: it puts bit WIDTH-1 of its word on miso when cs_n falls and moves to its next bit right
//             after each trailing edge; after the last trailing edge it drives random bits.
//   CPHA = 1: it drives random bits until the first leading edge, puts bit WIDTH-1 on miso right
//             after it, moves to its next bit right after each later leading edge, and keeps bit 0
//             until cs_n rises.
// While cs_n = 1 it drives a new random bit every cycle.
//
// Each test checks the outputs it is about (its mask): sclk_levels_and_phases checks sclk and cs_n,
// mosi_timing checks mosi against the exact timeline, and miso_capture checks rx_data in the done
// cycle. The other tests check every output.
module tb_spi_modes_checker #(
  parameter int          W    = 8,
  parameter int          D    = 2,
  parameter bit          CPOL = 1'b0,
  parameter bit          CPHA = 1'b0,
  parameter string       TAG  = "cpol0_cpha0_w8d2",
  parameter logic [31:0] SEED = 32'h2f6e2b1d
) (
  output logic finished
);
  localparam int L = D * (2 * W + 1);  // cycles with cs_n = 0 in one transfer

  localparam int C_CS   = 1;    // cs_n follows the timeline
  localparam int C_BUSY = 2;    // busy follows the timeline
  localparam int C_DONE = 4;    // done is 1 in the done cycle only
  localparam int C_SCLK = 8;    // sclk follows the timeline
  localparam int C_MOSI = 16;   // mosi has the expected bit in every cycle where the prompt fixes it
  localparam int C_RX   = 64;   // rx_data is the slave's word in the done cycle
  localparam int C_HOLD = 128;  // rx_data keeps that word until the next start is accepted
  localparam int C_ALL  = 255;

  logic         clk = 1'b0;
  logic         rst_n = 1'b0;
  logic         start = 1'b0;
  logic [W-1:0] tx_data = '0;
  logic         miso = 1'b0;
  logic         busy, done, sclk, cs_n, mosi;
  logic [W-1:0] rx_data;
  int           cycle = 0;

  spi_master_modes #(.WIDTH(W), .CLK_DIV(D), .CPOL(CPOL), .CPHA(CPHA)) dut (
    .clk(clk), .rst_n(rst_n), .start(start), .tx_data(tx_data), .busy(busy), .done(done),
    .rx_data(rx_data), .sclk(sclk), .cs_n(cs_n), .mosi(mosi), .miso(miso)
  );

  always #5 clk = ~clk;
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

  function automatic logic [W-1:0] rnd_word();
    return W'(next_rand());
  endfunction

  function automatic logic rnd_bit();
    return 1'(next_rand() >> 7);
  endfunction

  function automatic int rnd_int(int n);  // 0 .. n-1
    return int'(next_rand() % 32'(n));
  endfunction

  // A byte pattern repeated from the MSB down and cut to W bits: 8'hA5 gives 12'hA5A for W = 12.
  function automatic logic [W-1:0] rep(logic [7:0] b);
    logic [W-1:0] r;
    for (int i = 0; i < W; i++) r[W-1-i] = b[7 - (i % 8)];
    return r;
  endfunction

  // ---------------------------------------------------------------- model of the frame timeline
  int           pos = 0;         // 0: idle; 1 .. L: cycle of the frame after E; L + 1: the done cycle
  logic [W-1:0] m_tx;            // tx_data captured at E
  logic [W-1:0] m_word;          // the slave's word in the current transfer
  logic [W-1:0] m_rx;            // the word rx_data must show
  bit           m_hold = 1'b0;   // rx_data must equal m_rx in this cycle
  logic [W-1:0] word_q [$];      // slave words for the next transfers (random when empty)
  bit           mon_on = 1'b0;
  int           mask = C_ALL;
  logic         prev_sclk;

  // Whether sclk is away from CPOL in cycle p of the frame: CLK_DIV lead-in cycles at CPOL, then
  // CLK_DIV cycles away from it, CLK_DIV at it, ...
  function automatic logic in_pulse(int p);
    if (p <= D || p > L) return 1'b0;
    return (((p - D - 1) / D) % 2) == 0;
  endfunction

  // Index k of the bit mosi must carry (bit W-1-k) in cycle p of the frame, or -1 where it is free.
  // CPHA = 0: bit k from the cycle after E (k = 0) or from the cycle in which pulse k-1 ends, up to
  //           the cycle before the next change; free once the last pulse has ended.
  // CPHA = 1: bit k from the cycle in which pulse k starts up to the cycle before pulse k+1 starts;
  //           the last bit up to and including the cycle in which the last pulse ends.
  function automatic int mosi_index(int p);
    if (!CPHA) begin
      if (p < 1 || p > 2 * W * D) return -1;
      return (p - 1) / (2 * D);
    end
    if (p <= D || p > 2 * W * D + 1) return -1;
    return (p - D - 1) / (2 * D);
  endfunction

  // Steps the model over a rising edge at which start and tx_data were st and tx.
  function automatic void model_step(logic st, logic [W-1:0] tx);
    if (pos >= 1 && pos < L) begin
      pos++;
    end else if (pos == L) begin
      pos    = L + 1;
      m_rx   = m_word;
      m_hold = 1'b1;
    end else if (st === 1'b1) begin  // idle or done cycle: busy = 0, so start is accepted
      pos    = 1;
      m_tx   = tx;
      m_hold = 1'b0;
      if (word_q.size() > 0) m_word = word_q.pop_front();
      else m_word = rnd_word();
    end else begin
      pos = 0;
    end
  endfunction

  function automatic void check_bit(int what, string name, logic exp, logic got);
    if ((mask & what) != 0 && got !== exp) flag($sformatf("%s:%b", name, exp), $sformatf("%s:%b", name, got));
  endfunction

  function automatic void check_outputs();
    logic in_frame;
    int   k;
    in_frame = (pos >= 1 && pos <= L);
    check_bit(C_CS, "cs_n", !in_frame, cs_n);
    check_bit(C_BUSY, "busy", in_frame, busy);
    check_bit(C_DONE, "done", pos == L + 1, done);
    check_bit(C_SCLK, "sclk", in_pulse(pos) ^ CPOL, sclk);
    k = mosi_index(pos);
    if (k >= 0) check_bit(C_MOSI, "mosi", m_tx[W - 1 - k], mosi);
    if (pos == L + 1) begin
      if ((mask & C_RX) != 0 && rx_data !== m_rx)
        flag($sformatf("rx_data:0x%0h", m_rx), $sformatf("rx_data:0x%0h", rx_data));
    end else if (m_hold) begin
      if ((mask & C_HOLD) != 0 && rx_data !== m_rx)
        flag($sformatf("rx_data:0x%0h_held_until_next_start", m_rx), $sformatf("rx_data:0x%0h", rx_data));
    end
  endfunction

  // ---------------------------------------------------------------- model slave
  bit           s_on = 1'b0;  // the slave has seen cs_n fall
  int           s_edges;      // trailing (CPHA = 0) or leading (CPHA = 1) edges seen since then
  logic [W-1:0] s_word;

  function automatic void slave_step();
    if (cs_n !== 1'b0) begin
      s_on = 1'b0;
      miso = rnd_bit();
      return;
    end
    if (!s_on) begin
      s_on    = 1'b1;
      s_edges = 0;
      s_word  = m_word;
    end else if (!CPHA && prev_sclk === !CPOL && sclk === CPOL) begin
      s_edges++;
    end else if (CPHA && prev_sclk === CPOL && sclk === !CPOL) begin
      s_edges++;
    end
    if (!CPHA) begin
      if (s_edges < W) miso = s_word[W - 1 - s_edges];
      else miso = rnd_bit();
    end else begin
      if (s_edges == 0) miso = rnd_bit();
      else if (s_edges <= W) miso = s_word[W - s_edges];
    end
  endfunction

  always @(posedge clk) begin
    logic         st;
    logic [W-1:0] tx;
    st = start;
    tx = tx_data;
    #1;
    if (mon_on) begin
      model_step(st, tx);
      check_outputs();
    end
    slave_step();
    prev_sclk = sclk;
  end

  // ---------------------------------------------------------------- stimulus
  task automatic cyc(logic st, logic [W-1:0] tx);
    @(negedge clk);
    start   = st;
    tx_data = tx;
  endtask

  task automatic idle(int n);
    repeat (n) cyc(1'b0, rnd_word());
  endtask

  // One transfer of tx while the slave sends sw. In each busy cycle start is 1 with probability pct %.
  // Returns at the falling edge of the last busy cycle, so a transfer started next is back to back.
  task automatic xfer(logic [W-1:0] tx, logic [W-1:0] sw, int pct = 0);
    word_q.push_back(sw);
    cyc(1'b1, tx);
    for (int j = 0; j < L; j++) cyc(rnd_int(100) < pct, rnd_word());
  endtask

  // Reset for two rising edges, check the idle outputs, and release reset on a falling edge.
  task automatic do_reset();
    @(negedge clk);
    mon_on = 1'b0;
    rst_n  = 1'b0;
    start  = 1'b0;
    repeat (2) @(posedge clk);
    #2;
    check_bit(C_CS, "cs_n", 1'b1, cs_n);
    check_bit(C_BUSY, "busy", 1'b0, busy);
    check_bit(C_DONE, "done", 1'b0, done);
    check_bit(C_SCLK, "sclk", CPOL, sclk);
    pos    = 0;
    m_hold = 1'b0;
    word_q.delete();
    @(negedge clk);
    rst_n  = 1'b1;
    mon_on = 1'b1;
  endtask

  task automatic begin_test(string name, int m);
    @(negedge clk);
    mon_on = 1'b0;
    cur    = {TAG, "_", name};
    order.push_back(cur);
    mask   = m;
    do_reset();
  endtask

  initial begin
    finished = 1'b0;

    begin_test("reset_idle", C_ALL);
    idle(10);
    word_q.push_back(rnd_word());
    cyc(1'b1, rnd_word());
    repeat (L / 2) cyc(1'b0, rnd_word());
    do_reset();                     // reset in the middle of a transfer
    idle(5);
    xfer(rep(8'hb1), rep(8'h4e));   // the next transfer runs normally
    idle(3);

    begin_test("single_transfer", C_ALL);
    idle(3);
    xfer(rep(8'hb1), rep(8'h4e));   // both read differently in reverse bit order
    idle(6);

    begin_test("sclk_levels_and_phases", C_SCLK | C_CS);
    idle(2);
    xfer(rnd_word(), rnd_word());
    idle(4);
    xfer(rnd_word(), rnd_word());
    xfer(rnd_word(), rnd_word());
    idle(1);
    xfer(rnd_word(), rnd_word());
    idle(5);

    begin_test("mosi_timing", C_MOSI);
    idle(1);
    xfer(W'(1) << (W - 1), rnd_word());
    xfer(W'(1), rnd_word());
    idle(1);
    xfer(rep(8'haa), rnd_word());   // every bit differs from the one before
    xfer(rep(8'hb1), rnd_word());
    for (int i = 0; i < 10; i++) begin
      xfer(rnd_word(), rnd_word());
      idle(rnd_int(3));
    end
    idle(3);

    begin_test("miso_capture", C_RX);
    idle(1);
    xfer(rnd_word(), '0);
    xfer(rnd_word(), '1);
    idle(2);
    xfer(rnd_word(), rep(8'ha5));
    xfer(rnd_word(), rep(8'h5a));
    idle(1);
    xfer(rnd_word(), W'(1) << (W - 1));
    xfer(rnd_word(), W'(1));
    for (int i = 0; i < 10; i++) begin
      xfer(rnd_word(), rnd_word());
      idle(rnd_int(3));
    end
    idle(3);

    begin_test("back_to_back_transfers", C_ALL);
    idle(2);
    for (int i = 0; i < 4; i++) xfer(rnd_word(), rnd_word());
    idle(3);
    for (int i = 0; i < 3; i++) word_q.push_back(rnd_word());
    repeat (3 * (L + 1)) cyc(1'b1, rnd_word());  // start held at 1: a new transfer every L + 1 cycles
    idle(4);

    begin_test("random_transfers", C_ALL);
    idle(2);
    for (int i = 0; i < 50; i++) begin
      int k;
      k = rnd_int(100);
      xfer(rnd_word(), rnd_word(), 10);
      if (k < 35) idle(0);
      else if (k < 85) idle(1 + rnd_int(3));
      else idle(4 + rnd_int(10));
    end
    idle(3);

    @(negedge clk);
    mon_on = 1'b0;
    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic [7:0] f;

  tb_spi_modes_checker #(.W(8),  .D(2), .CPOL(1'b0), .CPHA(1'b0), .TAG("cpol0_cpha0_w8d2"),  .SEED(32'h2f6e2b1d)) c0 (.finished(f[0]));
  tb_spi_modes_checker #(.W(12), .D(1), .CPOL(1'b0), .CPHA(1'b0), .TAG("cpol0_cpha0_w12d1"), .SEED(32'h9c41a7e3)) c1 (.finished(f[1]));
  tb_spi_modes_checker #(.W(8),  .D(2), .CPOL(1'b0), .CPHA(1'b1), .TAG("cpol0_cpha1_w8d2"),  .SEED(32'h51d08c37)) c2 (.finished(f[2]));
  tb_spi_modes_checker #(.W(12), .D(1), .CPOL(1'b0), .CPHA(1'b1), .TAG("cpol0_cpha1_w12d1"), .SEED(32'h7a3e0f41)) c3 (.finished(f[3]));
  tb_spi_modes_checker #(.W(8),  .D(2), .CPOL(1'b1), .CPHA(1'b0), .TAG("cpol1_cpha0_w8d2"),  .SEED(32'hc8b25e09)) c4 (.finished(f[4]));
  tb_spi_modes_checker #(.W(12), .D(1), .CPOL(1'b1), .CPHA(1'b0), .TAG("cpol1_cpha0_w12d1"), .SEED(32'h3d9f61a5)) c5 (.finished(f[5]));
  tb_spi_modes_checker #(.W(8),  .D(2), .CPOL(1'b1), .CPHA(1'b1), .TAG("cpol1_cpha1_w8d2"),  .SEED(32'he41c7b92)) c6 (.finished(f[6]));
  tb_spi_modes_checker #(.W(12), .D(1), .CPOL(1'b1), .CPHA(1'b1), .TAG("cpol1_cpha1_w12d1"), .SEED(32'h0b6ad3f7)) c7 (.finished(f[7]));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f === 8'hff);
    $display("DONE");
    $finish;
  end
endmodule
