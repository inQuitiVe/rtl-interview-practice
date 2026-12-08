// Hidden testbench for seq_detector_n. Runs with LEN=4 and LEN=5; the pattern is set during reset.
module tb_seq_detector_n_checker #(
  parameter int    LEN = 4,
  parameter string TAG = "len4"
) (
  output logic finished
);
  logic           clk = 1'b0;
  logic           rst_n = 1'b0;
  logic [LEN-1:0] pattern = '0;
  logic           din = 1'b0;
  logic           detected;
  int             cycle = 0;

  seq_detector_n #(.LEN(LEN)) dut (.clk(clk), .rst_n(rst_n), .pattern(pattern), .din(din), .detected(detected));

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  logic [LEN-1:0] hist;      // model: the last LEN sampled bits
  int             seen;      // model: bits sampled since reset
  logic           prev_exp;  // model: detected as set by the last rising edge
  string          cur;
  string          order [$];
  string          first_fail [string];

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  task automatic begin_test(string name, logic [LEN-1:0] pat);
    rst_n    = 1'b0;
    din      = 1'b0;
    pattern  = pat;
    hist     = '0;
    seen     = 0;
    prev_exp = 1'b0;
    repeat (2) @(posedge clk);
    #1 rst_n = 1'b1;  // released just after a rising edge, so the next edge samples the first bit
    cur = {TAG, "_", name};
    order.push_back(cur);
  endtask

  task automatic bit_in(logic b);
    logic exp;
    @(negedge clk);
    din = b;
    #1;
    if (detected !== prev_exp) flag($sformatf("detected:%b", prev_exp), $sformatf("detected:%b", detected));
    @(posedge clk);
    hist = {hist[LEN-2:0], b};
    seen++;
    exp = (seen >= LEN && hist == pattern);
    prev_exp = exp;
    #1;
    if (detected !== exp) flag($sformatf("detected:%b", exp), $sformatf("detected:%b", detected));
  endtask

  task automatic pattern_bits(logic [LEN-1:0] p);
    for (int i = LEN - 1; i >= 0; i--) bit_in(p[i]);
  endtask

  initial begin
    logic [LEN-1:0] p;
    finished = 1'b0;

    p = LEN'(4'b1011) | (LEN'(1) << (LEN - 1));  // starts with 1
    begin_test("match_right_after_reset", p);
    pattern_bits(p);
    for (int i = 0; i < 3; i++) bit_in(1'b0);

    begin_test("leading_zero_pattern", LEN'(2));  // 0...010
    bit_in(1'b1);
    bit_in(1'b0);                                // only two bits seen: no match yet
    for (int i = 0; i < LEN; i++) bit_in(1'b0);
    pattern_bits(LEN'(2));

    begin_test("all_zero_pattern", '0);
    for (int i = 0; i < 3 * LEN; i++) bit_in(1'b0);

    begin_test("all_ones_overlap", '1);
    for (int i = 0; i < 3 * LEN; i++) bit_in(1'b1);
    bit_in(1'b0);

    begin_test("random_pattern_stream", LEN'($urandom));
    for (int i = 0; i < 1500; i++) bit_in($urandom_range(1));

    begin_test("sparse_pattern_stream", LEN'(1) << (LEN - 1));  // 10...0
    for (int i = 0; i < 1500; i++) bit_in($urandom_range(3) == 0);

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic f4, f5;

  tb_seq_detector_n_checker #(.LEN(4), .TAG("len4")) c4 (.finished(f4));
  tb_seq_detector_n_checker #(.LEN(5), .TAG("len5")) c5 (.finished(f5));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f4 === 1'b1 && f5 === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
