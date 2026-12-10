// Hidden testbench for mux_gates.
// mux2 is not defined here: the candidate's file holds it next to mux_gates.
// The module has no clock. Each test drives the four input pairs in order (the truth table), then
// a fixed walk that changes the inputs from every pair to every other pair, so an output that
// remembers an earlier input is caught, then 16 random pairs from a fixed seed. One output is
// checked per test, 2 time units after the inputs change, against a model in this file. cycle= in
// a FAIL line is the vector number from the start of the run; vector n is applied at time 10*n.
module tb;
  logic a = 1'b0;
  logic b = 1'b0;
  logic y_not, y_and, y_or, y_xor;
  int   vec = 0;
  bit   done = 1'b0;

  mux_gates dut (.a(a), .b(b), .y_not(y_not), .y_and(y_and), .y_or(y_or), .y_xor(y_xor));

  typedef enum int { G_NOT, G_AND, G_OR, G_XOR } gate_e;

  string       cur;
  string       order [$];
  string       first_fail [string];
  logic [31:0] rng = 32'h6d75_7832;

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", vec, expected, got);
  endfunction

  function automatic logic [31:0] rnd32();
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return rng;
  endfunction

  function automatic string port_name(gate_e g);
    case (g)
      G_NOT:   return "y_not";
      G_AND:   return "y_and";
      G_OR:    return "y_or";
      default: return "y_xor";
    endcase
  endfunction

  // Model: the gate the output must compute.
  function automatic logic model(gate_e g, logic x, logic y);
    case (g)
      G_NOT:   return ~x;
      G_AND:   return x & y;
      G_OR:    return x | y;
      default: return x ^ y;
    endcase
  endfunction

  function automatic logic dut_out(gate_e g);
    case (g)
      G_NOT:   return y_not;
      G_AND:   return y_and;
      G_OR:    return y_or;
      default: return y_xor;
    endcase
  endfunction

  // One vector: drive a and b, let them settle, compare one output with the model.
  task automatic vector(gate_e g, logic va, logic vb);
    logic exp, got;
    a = va;
    b = vb;
    #2;
    exp = model(g, va, vb);
    got = dut_out(g);
    if (got !== exp)
      flag($sformatf("a=%b,b=%b:%s=%b", va, vb, port_name(g), exp), $sformatf("%s=%b", port_name(g), got));
    #8;
    vec++;
  endtask

  // Input pairs {a, b} as 0..3. Each of the 12 changes between two different pairs occurs once.
  int walk [13] = '{0, 1, 0, 2, 0, 3, 1, 2, 1, 3, 2, 3, 0};

  task automatic truth_table(string name, gate_e g);
    logic [31:0] r;
    cur = name;
    order.push_back(cur);
    for (int k = 0; k < 4; k++) vector(g, k[1], k[0]);
    for (int k = 0; k < 13; k++) vector(g, walk[k][1], walk[k][0]);
    for (int k = 0; k < 16; k++) begin
      r = rnd32();
      vector(g, r[9], r[3]);
    end
  endtask

  initial begin
    truth_table("not_truth_table", G_NOT);
    truth_table("and_truth_table", G_AND);
    truth_table("or_truth_table", G_OR);
    truth_table("xor_truth_table", G_XOR);
    done = 1'b1;
  end

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    // Watchdog: the tests need 132 vectors of 10 time units; allow ten times that.
    for (int t = 0; t < 1320 && !done; t++) #10;
    if (!done) flag("finished_in_time", "watchdog_timeout");
    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    $display("DONE");
    $finish;
  end
endmodule
