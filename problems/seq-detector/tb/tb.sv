// Hidden testbench for seq_detector.
// din is driven on the falling edge; detected is checked just after each rising edge against a model.
module tb;
  logic clk = 1'b0;
  logic rst_n = 1'b0;
  logic din = 1'b0;
  logic detected;
  int   cycle = 0;

  seq_detector dut (.clk(clk), .rst_n(rst_n), .din(din), .detected(detected));

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  logic [3:0] hist;   // model: the last four sampled bits
  int         seen;   // model: bits sampled since reset
  logic       prev_exp;  // model: detected as set by the last rising edge
  string      cur;
  string      order [$];
  string      first_fail [string];

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  task automatic begin_test(string name);
    rst_n = 1'b0;
    din   = 1'b0;
    hist  = '0;
    seen  = 0;
    prev_exp = 1'b0;
    repeat (2) @(posedge clk);
    #1;
    if (detected !== 1'b0) flag("detected:0", $sformatf("detected:%b", detected));
    rst_n = 1'b1;  // released just after a rising edge, so the next edge samples the first bit
    cur = name;
    order.push_back(cur);
  endtask

  // Drive one bit, then check the output after the edge that samples it.
  task automatic bit_in(logic b);
    logic exp;
    @(negedge clk);
    din = b;
    #1;  // between edges, detected still shows what the last edge produced
    if (detected !== prev_exp) flag($sformatf("detected:%b", prev_exp), $sformatf("detected:%b", detected));
    @(posedge clk);
    hist = {hist[2:0], b};
    seen++;
    exp = (seen >= 4 && hist == 4'b1011);
    prev_exp = exp;
    #1;
    if (detected !== exp) flag($sformatf("detected:%b", exp), $sformatf("detected:%b", detected));
  endtask

  task automatic bits(string s);
    for (int i = 0; i < s.len(); i++) bit_in(s[i] == "1");
  endtask

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;

    begin_test("reset_state");
    bits("000");

    begin_test("single_match");
    bits("10110000");

    begin_test("overlapping_matches");
    bits("1011011011000");

    begin_test("partial_match_fallback");
    bits("10101100");      // 1010 breaks a partial match, then 1011 completes
    bits("1001011000");    // 100 breaks, 1011 completes
    bits("111011000");     // leading ones before the match

    begin_test("no_false_positive");
    bits("1010101001110011100000");

    begin_test("reset_clears_history");
    bits("101");
    rst_n = 1'b0;
    hist = '0;
    seen = 0;
    prev_exp = 1'b0;
    repeat (2) @(posedge clk);
    #1 rst_n = 1'b1;
    bits("1000");          // 101 before the reset plus this 1 must not match

    begin_test("random_stream");
    for (int i = 0; i < 1500; i++) bit_in($urandom_range(1));

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    $display("DONE");
    $finish;
  end
endmodule
