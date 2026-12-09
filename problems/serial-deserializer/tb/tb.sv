// Hidden testbench for des. Every test runs on DATA_SZ=8 and DATA_SZ=2.
// sig is driven on the falling edge. A model of the receiver follows every sampled bit and gives the
// exact done of every cycle: done is checked just after each rising edge and again just after the
// next falling edge (it must not change between edges). out is checked only in a cycle where done
// is 1, since it may hold any value otherwise.
module tb_des_checker #(
  parameter int          DATA_SZ = 8,
  parameter string       TAG     = "sz8",
  parameter logic [31:0] SEED    = 32'h5eed0001
) (
  output logic finished
);
  logic               clk = 1'b0;
  logic               rst_n = 1'b0;
  logic               sig = 1'b1;
  logic               done;
  logic [DATA_SZ-1:0] out;
  int                 cycle = 0;

  des #(.DATA_SZ(DATA_SZ)) dut (.clk(clk), .rst_n(rst_n), .sig(sig), .done(done), .out(out));

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  // Model of the receiver.
  int                 m_state;  // 0: waiting for a start bit, 1: taking data bits, 2: waiting for the stop bit
  int                 m_cnt;    // data bits taken so far
  logic [DATA_SZ-1:0] m_data;   // data bits of the current frame, first one in bit 0
  logic               m_done;   // done as set by the last rising edge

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

  function automatic int rand_range(int lo, int hi);
    return lo + int'(next_rand() % 32'(hi - lo + 1));
  endfunction

  function automatic void model_reset();
    m_state = 0;
    m_cnt   = 0;
    m_data  = '0;
    m_done  = 1'b0;
  endfunction

  // What the rising edge that samples b does to the receiver.
  function automatic void model_step(logic b);
    m_done = 1'b0;
    case (m_state)
      0: begin
        if (!b) begin
          m_state = 1;
          m_cnt   = 0;
        end
      end
      1: begin
        m_data[m_cnt] = b;
        m_cnt++;
        if (m_cnt == DATA_SZ) m_state = 2;
      end
      default: begin
        if (b) begin
          m_done  = 1'b1;
          m_state = 0;
        end
      end
    endcase
  endfunction

  function automatic void check_outputs();
    if (done !== m_done) flag($sformatf("done:%b", m_done), $sformatf("done:%b", done));
    else if (m_done && out !== m_data) flag($sformatf("out:0x%0h", m_data), $sformatf("out:0x%0h", out));
  endfunction

  // Reset for at least two edges with the line at `line`, then release just after a rising edge,
  // so the next edge samples the first bit.
  task automatic do_reset(logic line, int edges);
    rst_n = 1'b0;
    sig   = line;
    model_reset();
    repeat (edges) @(posedge clk);
    #1;
    if (done !== 1'b0) flag("done:0", $sformatf("done:%b", done));
    rst_n = 1'b1;
  endtask

  task automatic begin_test(string name);
    cur = {TAG, "_", name};
    order.push_back(cur);
    do_reset(1'b1, 2);
  endtask

  // Drive one bit, then check the output after the edge that samples it.
  task automatic bit_in(logic b);
    @(negedge clk);
    sig = b;
    #1;  // between edges, done still shows what the last edge produced
    check_outputs();
    @(posedge clk);
    model_step(b);
    #1;
    check_outputs();
  endtask

  task automatic idle(int n);
    repeat (n) bit_in(1'b1);
  endtask

  // One frame: start bit, the data bits LSB first, `late` extra 0s where the stop bit should be,
  // then the stop bit.
  task automatic frame(logic [DATA_SZ-1:0] data, int late = 0);
    bit_in(1'b0);
    for (int i = 0; i < DATA_SZ; i++) bit_in(data[i]);
    repeat (late) bit_in(1'b0);
    bit_in(1'b1);
  endtask

  localparam logic [DATA_SZ-1:0] ONE  = DATA_SZ'(1);                  // only the first data bit is 1
  localparam logic [DATA_SZ-1:0] TOP  = DATA_SZ'(1) << (DATA_SZ - 1);  // only the last data bit is 1
  localparam logic [DATA_SZ-1:0] ASYM = DATA_SZ'(32'h000000b1);       // reads differently in reverse order
  localparam logic [DATA_SZ-1:0] ALT  = DATA_SZ'(32'h55555555);       // alternating, first data bit 1

  initial begin
    finished = 1'b0;

    begin_test("reset_state");
    idle(5);
    // A long reset while the line carries a whole frame: nothing may come out of it.
    rst_n = 1'b0;
    model_reset();
    @(negedge clk) sig = 1'b0;
    for (int i = 0; i < DATA_SZ; i++) @(negedge clk) sig = ASYM[i];
    @(negedge clk) sig = 1'b1;
    do_reset(1'b1, 2);
    idle(2 * DATA_SZ + 6);

    begin_test("idle_line_no_done");
    idle(3 * (DATA_SZ + 2) + 20);

    begin_test("single_frame");
    idle(2);
    frame(ASYM);
    idle(3);
    frame(ONE);
    idle(3);
    frame(TOP);
    idle(3);

    begin_test("data_bits_with_zeros_and_ones");
    idle(1);
    frame('0);   // data 0s must not be taken as a new start bit
    idle(2);
    frame('1);   // data 1s must not be taken as the stop bit
    idle(2);
    frame(ALT);
    idle(2);
    frame(~ALT);
    idle(2);

    begin_test("back_to_back_frames");
    frame(ASYM);  // the start bit is sampled on the first edge after reset
    frame('0);
    frame('1);
    frame(ONE);
    frame(~ASYM);
    frame(TOP);
    frame(ALT);
    frame(DATA_SZ'(next_rand()));
    idle(3);

    begin_test("stop_bit_late");
    idle(1);
    frame(ASYM, 1);
    idle(2);
    frame(ONE, 3);
    frame(TOP, 2);   // back to back after a late stop bit
    idle(2);
    frame('1, 13);
    frame(~ASYM, 6);
    idle(3);

    begin_test("gap_between_frames");
    idle(1);
    frame(ASYM);
    idle(1);
    frame(~ASYM);
    idle(2);
    frame(ONE);
    idle(3);
    frame(TOP);
    idle(5);
    frame('0);
    idle(11);
    frame(ALT);
    idle(4);

    begin_test("reset_mid_frame");
    idle(1);
    // Reset in the middle of the data bits: that frame never completes.
    bit_in(1'b0);
    for (int i = 0; i < DATA_SZ / 2; i++) bit_in(ASYM[i]);
    do_reset(1'b0, 3);
    idle(2);
    frame(~ASYM);
    idle(2);
    // Reset while waiting for a late stop bit: the 1 that follows must not complete a frame.
    bit_in(1'b0);
    for (int i = 0; i < DATA_SZ; i++) bit_in(ONE[i]);
    bit_in(1'b0);
    do_reset(1'b0, 2);
    idle(DATA_SZ + 3);
    frame(ASYM);
    idle(2);

    begin_test("random_frames");
    for (int i = 0; i < 300; i++) begin
      int gap, late;
      gap  = (rand_range(0, 9) < 4) ? 0 : rand_range(1, 6);
      late = (rand_range(0, 9) < 7) ? 0 : rand_range(1, 4);
      idle(gap);
      frame(DATA_SZ'(next_rand()), late);
    end
    idle(3);

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic f8, f2;

  tb_des_checker #(.DATA_SZ(8), .TAG("sz8"), .SEED(32'h1d5e7a01)) c8 (.finished(f8));
  tb_des_checker #(.DATA_SZ(2), .TAG("sz2"), .SEED(32'h2b0c4e93)) c2 (.finished(f2));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f8 === 1'b1 && f2 === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
