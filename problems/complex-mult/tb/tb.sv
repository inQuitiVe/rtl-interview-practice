// Hidden testbench for cmult3.
// One instance per width: W = 4, 8 and 12. zero_inputs, real_only and imag_only run on every
// width and are reported once (a FAIL line names the width); the other test names end in their
// width. The module has no clock: a new input vector is driven every 10 time units and both
// outputs are checked 5 units later, after they have settled. cycle= in a FAIL line is the vector
// slot: that vector is driven at time 10*cycle in the wave. The expected product comes from a
// model in 64-bit integers, shown in the wave as exp_re and exp_im.
// exhaustive_w4 (all 65536 input combinations) runs on a fourth instance, x4, which is left out
// of the wave to keep the file small (Verilator ignores $dumpoff, so tracing_off is used). If it
// finds a mismatch, its first failing vector is driven again on u4 after every instance has
// finished, so the FAIL line points at a vector in the wave.

module cm_unit #(
  parameter int          W     = 8,
  parameter logic [31:0] SEED  = 32'h1,
  parameter bit          SWEEP = 1'b0,  // 1: run only the exhaustive sweep
  parameter int          NRAND = 0      // random vectors after the directed tests
);
  localparam int PW = 2 * W + 1;

  logic signed [W-1:0]  a_re = '0;
  logic signed [W-1:0]  a_im = '0;
  logic signed [W-1:0]  b_re = '0;
  logic signed [W-1:0]  b_im = '0;
  logic signed [PW-1:0] p_re;
  logic signed [PW-1:0] p_im;
  logic signed [PW-1:0] exp_re = '0;
  logic signed [PW-1:0] exp_im = '0;
  bit                   done = 1'b0;

  cmult3 #(.W(W)) dut (
    .a_re(a_re), .a_im(a_im), .b_re(b_re), .b_im(b_im),
    .p_re(p_re), .p_im(p_im)
  );

  // Bookkeeping, kept out of the wave.
  /* verilator tracing_off */
  int          vec = 0;
  string       cur;
  string       order [$];
  string       first_fail [string];
  logic [31:0] rng = SEED;
  bit          found = 1'b0;   // a mismatch was seen; fail_in holds its inputs
  longint      fail_in [4];
  /* verilator tracing_on */

  function automatic int n_tests();
    return order.size();
  endfunction

  function automatic string test_name(int i);
    return order[i];
  endfunction

  function automatic string failmsg(string name);
    if (first_fail.exists(name)) return first_fail[name];
    return "";
  endfunction

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", vec, expected, got);
  endfunction

  function automatic logic [31:0] rnd32();
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return rng;
  endfunction

  function automatic int rnd(int n);
    return int'(rnd32() % 32'(n));
  endfunction

  localparam longint MINV = -(longint'(1) << (W - 1));
  localparam longint MAXV = (longint'(1) << (W - 1)) - 1;

  // The six edge values: most negative, most negative + 1, -1, 0, 1, most positive.
  function automatic longint edge_val(int k);
    case (k)
      0:       return MINV;
      1:       return MINV + 1;
      2:       return -1;
      3:       return 0;
      4:       return 1;
      default: return MAXV;
    endcase
  endfunction

  // A random W-bit value; one time in eight it is an edge value.
  function automatic longint rnd_val();
    logic [31:0] u;
    if (rnd(8) == 0) return edge_val(rnd(6));
    u = rnd32() % (32'd1 << W);
    return MINV + longint'(u);
  endfunction

  // A vector is 10 time units long: the outputs are checked 5 units after the inputs change.
  // The sweep instance uses 1 unit per vector (checked 1 unit after the change), so its 65536
  // vectors take about as long as the other instances' tests.
  localparam int SETTLE = SWEEP ? 1 : 5;
  localparam int HOLD   = SWEEP ? 0 : 5;

  // One vector: drive the inputs, wait for the outputs to settle, compare with the exact product.
  task automatic vector(longint ar, longint ai, longint br, longint bi);
    longint er, ei;
    vec = int'($time / 64'(SETTLE + HOLD));
    a_re = W'(ar);
    a_im = W'(ai);
    b_re = W'(br);
    b_im = W'(bi);
    er = ar * br - ai * bi;
    ei = ar * bi + ai * br;
    exp_re = PW'(er);
    exp_im = PW'(ei);
    #(SETTLE);
    if (p_re !== exp_re || p_im !== exp_im) begin
      flag($sformatf("W%0d:a_re=%0d,a_im=%0d,b_re=%0d,b_im=%0d:p_re=%0d,p_im=%0d", W, ar, ai, br, bi, er, ei),
           $sformatf("p_re=%0d,p_im=%0d", p_re, p_im));
      if (!found) begin
        found = 1'b1;
        fail_in = '{ar, ai, br, bi};
      end
    end
    if (HOLD > 0) #(HOLD);
  endtask

  task automatic begin_test(string name);
    cur = name;
    order.push_back(cur);
  endtask

  // Drives one vector as test `name` (used to show x4's first failing vector on u4).
  task automatic replay(string name, longint ar, longint ai, longint br, longint bi);
    begin_test(name);
    vector(ar, ai, br, bi);
  endtask

  initial begin
    if (SWEEP) begin
      // Every input combination: 2^(4W) vectors (65536 at W = 4).
      begin_test($sformatf("exhaustive_w%0d", W));
      for (longint ar = MINV; ar <= MAXV; ar++)
        for (longint ai = MINV; ai <= MAXV; ai++)
          for (longint br = MINV; br <= MAXV; br++)
            for (longint bi = MINV; bi <= MAXV; bi++) vector(ar, ai, br, bi);
    end else begin
      // Both operands zero, then one operand zero and the other at edge or random values.
      begin_test("zero_inputs");
      vector(0, 0, 0, 0);
      for (int i = 0; i < 6; i++)
        for (int j = 0; j < 6; j++) begin
          vector(0, 0, edge_val(i), edge_val(j));
          vector(edge_val(i), edge_val(j), 0, 0);
        end
      for (int k = 0; k < 40; k++) begin
        vector(0, 0, rnd_val(), rnd_val());
        vector(rnd_val(), rnd_val(), 0, 0);
      end

      // Imaginary parts zero: p_re = a_re*b_re, p_im = 0.
      begin_test("real_only");
      for (int i = 0; i < 6; i++)
        for (int j = 0; j < 6; j++) vector(edge_val(i), 0, edge_val(j), 0);
      for (int k = 0; k < 200; k++) vector(rnd_val(), 0, rnd_val(), 0);

      // Real parts zero: p_re = -a_im*b_im, p_im = 0.
      begin_test("imag_only");
      for (int i = 0; i < 6; i++)
        for (int j = 0; j < 6; j++) vector(0, edge_val(i), 0, edge_val(j));
      for (int k = 0; k < 200; k++) vector(0, rnd_val(), 0, rnd_val());

      // Every combination of the six edge values on the four inputs (6^4 = 1296 vectors),
      // including all four at the most negative value, where p_im = 2^(2W-1).
      begin_test($sformatf("corner_values_w%0d", W));
      for (int i = 0; i < 6; i++)
        for (int j = 0; j < 6; j++)
          for (int k = 0; k < 6; k++)
            for (int l = 0; l < 6; l++) vector(edge_val(i), edge_val(j), edge_val(k), edge_val(l));

      if (NRAND > 0) begin
        begin_test($sformatf("random_w%0d", W));
        for (int k = 0; k < NRAND; k++) vector(rnd_val(), rnd_val(), rnd_val(), rnd_val());
      end
    end
    done = 1'b1;
  end
endmodule

module tb;
  cm_unit #(.W(4),  .SEED(32'h1357_9bdf)) u4 ();
  cm_unit #(.W(8),  .SEED(32'h2468_ace1), .NRAND(4000)) u8 ();
  cm_unit #(.W(12), .SEED(32'h0bad_cafe), .NRAND(4000)) u12 ();
  /* verilator tracing_off */
  cm_unit #(.W(4),  .SEED(32'h5eed_f00d), .SWEEP(1'b1)) x4 ();
  /* verilator tracing_on */

  string names [$];

  function automatic void add_name(string n);
    foreach (names[i]) if (names[i] == n) return;
    names.push_back(n);
  endfunction

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    while (!(u4.done && u8.done && u12.done && x4.done)) #10;
    if (x4.found) u4.replay(x4.test_name(0), x4.fail_in[0], x4.fail_in[1], x4.fail_in[2], x4.fail_in[3]);
    for (int t = 0; t < u4.n_tests(); t++) add_name(u4.test_name(t));
    for (int t = 0; t < x4.n_tests(); t++) add_name(x4.test_name(t));
    for (int t = 0; t < u8.n_tests(); t++) add_name(u8.test_name(t));
    for (int t = 0; t < u12.n_tests(); t++) add_name(u12.test_name(t));
    foreach (names[i]) begin
      string m;
      m = u4.failmsg(names[i]);
      if (m == "") m = x4.failmsg(names[i]);
      if (m == "") m = u8.failmsg(names[i]);
      if (m == "") m = u12.failmsg(names[i]);
      if (m == "") $display("TEST %s PASS", names[i]);
      else         $display("TEST %s FAIL %s", names[i], m);
    end
    $display("DONE");
    $finish;
  end
endmodule
