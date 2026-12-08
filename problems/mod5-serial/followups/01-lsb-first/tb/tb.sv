// Hidden testbench for mod5_lsb.
// din is driven on the falling edge; rem is checked just after each rising edge against a model.
module tb;
  logic       clk = 1'b0;
  logic       rst_n = 1'b0;
  logic       din = 1'b0;
  logic [2:0] rem;
  int         cycle = 0;

  mod5_lsb dut (.clk(clk), .rst_n(rst_n), .din(din), .rem(rem));

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  int    model;     // model: sum of weighted bits since reset, mod 5
  int    weight;    // model: weight 2^k mod 5 of the next bit
  string cur;
  string order [$];
  string first_fail [string];
  logic [31:0] rng = 32'h2c0ffee1;  // own generator, so runs are reproducible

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
    rst_n  = 1'b0;
    din    = 1'b0;
    model  = 0;
    weight = 1;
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
    exp = (prev_rem + (b ? weight : 0)) % 5;
    model = exp;
    weight = (2 * weight) % 5;
    #1;
    if (rem !== 3'(exp)) flag($sformatf("rem:%0d", exp), $sformatf("rem:%0d", rem));
  endtask

  // Bits in arrival order: the first character is the first bit sampled (the least significant).
  task automatic bits(string s);
    for (int i = 0; i < s.len(); i++) bit_in(s[i] == "1");
  endtask

  initial begin
    // Model self-check: the weight sequence 2^k mod 5 has period 4 (1, 2, 4, 3) and matches exact powers of two.
    longint p = 1;
    int     w = 1;
    for (int k = 0; k < 60; k++) begin
      if (w != int'(p % 5)) $error("weight model mismatch at k=%0d", k);
      if (w != ((k % 4 == 0) ? 1 : (k % 4 == 1) ? 2 : (k % 4 == 2) ? 4 : 3)) $error("weight period mismatch at k=%0d", k);
      p = p * 2;
      w = (2 * w) % 5;
    end

    $dumpfile("wave.vcd");
    $dumpvars;

    begin_test("reset_state");
    repeat (3) @(negedge clk);
    #1;
    if (rem !== 3'd0) flag("rem:0", $sformatf("rem:%0d", rem));

    begin_test("short_numbers");
    bits("1");          // 1
    do_reset();
    bits("01");         // 2
    do_reset();
    bits("101");        // 1 + 4 = 5 -> 0
    do_reset();
    bits("1101");       // 1 + 2 + 8 = 11 -> 1
    do_reset();
    bits("11111");      // 31 -> 1
    do_reset();
    bits("0010011");    // 100 -> 0
    do_reset();
    bits("0111001");    // 78 -> 3 (read as 1001110, MSB first)
    do_reset();
    bits("00001");      // weight 2^4 = 16 -> 1, so the weight wraps after four bits

    begin_test("long_stream");
    for (int i = 0; i < 300; i++) bit_in(1'b1);
    for (int i = 0; i < 200; i++) bit_in(1'b0);
    for (int i = 0; i < 2500; i++) bit_in(next_bit());

    begin_test("reset_mid_stream");
    bits("1101101");    // 7 bits: weight phase is 3 when reset hits
    do_reset();
    bits("0110");
    bits("1");
    do_reset();
    bits("10");         // 2 bits: phase 2 at reset
    do_reset();
    bits("01");         // second bit has weight 2, not 4
    do_reset();
    bits("111");        // 7 -> 2
    rst_n = 1'b0;       // reset applied while din is held at 1
    din   = 1'b1;
    model = 0;
    weight = 1;
    repeat (2) @(posedge clk);
    #1;
    if (rem !== 3'd0) flag("rem:0", $sformatf("rem:%0d", rem));
    rst_n = 1'b1;
    bits("011");        // 2 + 4 = 6 -> 1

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
