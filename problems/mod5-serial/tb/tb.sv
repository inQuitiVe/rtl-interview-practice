// Hidden testbench for mod5.
// din is driven on the falling edge; rem is checked just after each rising edge against a model.
module tb;
  logic       clk = 1'b0;
  logic       rst_n = 1'b0;
  logic       din = 1'b0;
  logic [2:0] rem;
  int         cycle = 0;

  mod5 dut (.clk(clk), .rst_n(rst_n), .din(din), .rem(rem));

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  int    model;     // model: value of all bits sampled since reset, mod 5
  string cur;
  string order [$];
  string first_fail [string];
  logic [31:0] rng = 32'h1badf00d;  // own generator, so runs are reproducible

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  function automatic logic next_bit();
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return rng[7];
  endfunction

  // Reset for two edges, then release just after a rising edge so the next edge samples the first bit.
  task automatic do_reset();
    rst_n = 1'b0;
    din   = 1'b0;
    model = 0;
    repeat (2) @(posedge clk);
    #1;
    if (rem !== 3'd0) flag("rem:0", $sformatf("rem:%0d", rem));
    rst_n = 1'b1;
  endtask

  task automatic begin_test(string name);
    cur = name;
    order.push_back(cur);
    do_reset();
  endtask

  // Drive one bit, then check the output after the edge that samples it.
  task automatic bit_in(logic b);
    int exp;
    int prev_rem;
    @(negedge clk);
    din = b;
    prev_rem = model;
    #1;  // between edges, rem still shows what the last edge produced
    if (rem !== 3'(prev_rem)) flag($sformatf("rem:%0d", prev_rem), $sformatf("rem:%0d", rem));
    @(posedge clk);
    exp = (2 * prev_rem + (b ? 1 : 0)) % 5;
    model = exp;
    #1;
    if (rem !== 3'(exp)) flag($sformatf("rem:%0d", exp), $sformatf("rem:%0d", rem));
  endtask

  task automatic bits(string s);
    for (int i = 0; i < s.len(); i++) bit_in(s[i] == "1");
  endtask

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;

    begin_test("reset_state");
    repeat (3) @(negedge clk);
    #1;
    if (rem !== 3'd0) flag("rem:0", $sformatf("rem:%0d", rem));

    begin_test("short_numbers");
    bits("1");        // 1
    do_reset();
    bits("10");       // 2
    do_reset();
    bits("101");      // 5 -> 0
    do_reset();
    bits("1011");     // 11 -> 1
    do_reset();
    bits("11111");    // 31 -> 1
    do_reset();
    bits("1100100");  // 100 -> 0
    do_reset();
    bits("1001110");  // 78 -> 3

    begin_test("leading_zeros");
    bits("000");
    bits("1011");
    do_reset();
    bits("0000000000");
    bits("11");       // 3
    bits("000000");   // 192 -> 2

    begin_test("all_transitions");
    // For each remainder r, reach it with a short stream, then apply each input bit.
    for (int r = 0; r < 5; r++) begin
      for (int d = 0; d < 2; d++) begin
        do_reset();
        case (r)
          0: ;                // empty stream
          1: bits("1");
          2: bits("10");
          3: bits("11");
          4: bits("100");
        endcase
        bit_in(d[0]);
      end
    end

    begin_test("long_stream");
    // 3000 bits: long runs of ones and zeros first, then pseudo-random bits.
    for (int i = 0; i < 300; i++) bit_in(1'b1);
    for (int i = 0; i < 200; i++) bit_in(1'b0);
    for (int i = 0; i < 2500; i++) bit_in(next_bit());

    begin_test("reset_mid_stream");
    bits("1101101");
    do_reset();
    bits("1011");     // must give 1, not a continuation of the old number
    bits("0110");
    do_reset();
    bits("10");
    // reset applied while din is held at 1
    rst_n = 1'b0;
    din   = 1'b1;
    model = 0;
    repeat (2) @(posedge clk);
    #1;
    if (rem !== 3'd0) flag("rem:0", $sformatf("rem:%0d", rem));
    rst_n = 1'b1;
    bits("1100");     // 12 -> 2

    begin_test("random_model");
    for (int i = 0; i < 1500; i++) bit_in(next_bit());

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    $display("DONE");
    $finish;
  end
endmodule
