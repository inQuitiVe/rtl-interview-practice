// Hidden testbench for lfsr8_x8. Inputs change on falling edges; a monitor samples them at each
// rising edge, advances a model (eight steps per enabled edge), and checks state just after
// the edge.
module tb;
  localparam int STEPS = 8;

  logic       clk = 1'b0;
  logic       rst_n = 1'b0;
  logic       en = 1'b0;
  logic       load = 1'b0;
  logic [7:0] seed = '0;
  logic [7:0] state;
  int         cycle = 0;

  lfsr8_x8 dut (.clk(clk), .rst_n(rst_n), .en(en), .load(load), .seed(seed), .state(state));

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  bit         active = 1'b0;
  logic [7:0] model;
  string      cur;
  string      order [$];
  string      first_fail [string];

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  function automatic logic [7:0] advance(logic [7:0] s);
    for (int i = 0; i < STEPS; i++) s = {s[6:0], s[7] ^ s[5] ^ s[4] ^ s[3]};
    return s;
  endfunction

  always @(posedge clk) begin
    logic       l, e;
    logic [7:0] sd;
    l  = load;
    e  = en;
    sd = seed;
    #1;
    if (active) begin
      if (l)      model = (sd == 8'h00) ? 8'h01 : sd;
      else if (e) model = advance(model);
      if (state !== model) flag($sformatf("state:%02h", model), $sformatf("state:%02h", state));
    end
  end

  task automatic begin_test(string name);
    active = 1'b0;
    rst_n  = 1'b0;
    en     = 1'b0;
    load   = 1'b0;
    seed   = '0;
    repeat (2) @(posedge clk);
    #1;
    cur = name;
    order.push_back(cur);
    if (state !== 8'h01) flag("state:01_in_reset", $sformatf("state:%02h", state));
    rst_n  = 1'b1;
    model  = 8'h01;
    active = 1'b1;
  endtask

  // Drive one cycle of inputs.
  task automatic drive(logic e, logic l, logic [7:0] s);
    @(negedge clk);
    en   = e;
    load = l;
    seed = s;
  endtask

  task automatic run(int n);
    repeat (n) drive(1'b1, 1'b0, 8'($urandom));
  endtask

  initial begin
    bit seen [256];

    begin_test("reset_value");
    repeat (5) drive(1'b0, 1'b0, 8'($urandom));

    begin_test("first_steps");
    run(20);

    begin_test("full_period");
    foreach (seen[i]) seen[i] = 1'b0;
    for (int i = 0; i < 255; i++) begin
      drive(1'b1, 1'b0, 8'h00);
      if (state === 8'h00) flag("nonzero_state", "state:00");
      else if (seen[state]) flag("each_state_once_per_period", $sformatf("state:%02h_repeated_after_%0d_steps", state, i));
      else seen[state] = 1'b1;
    end
    drive(1'b0, 1'b0, 8'h00);
    if (state !== 8'h01) flag("state:01_after_255_enabled_edges", $sformatf("state:%02h", state));

    begin_test("hold_when_disabled");
    run(5);
    repeat (10) drive(1'b0, 1'b0, 8'($urandom));
    run(5);
    repeat (3) drive(1'b0, 1'b0, 8'($urandom));

    begin_test("load_seed");
    drive(1'b0, 1'b1, 8'hC3);
    run(12);
    drive(1'b0, 1'b1, 8'hFF);
    run(12);
    drive(1'b0, 1'b1, 8'h80);
    repeat (4) drive(1'b0, 1'b0, 8'h00);
    run(12);

    begin_test("zero_seed_loads_one");
    run(7);
    drive(1'b0, 1'b1, 8'h00);
    drive(1'b0, 1'b0, 8'h00);
    run(20);

    begin_test("load_beats_enable");
    run(3);
    drive(1'b1, 1'b1, 8'h5A);
    drive(1'b1, 1'b1, 8'h5A);
    run(6);
    drive(1'b1, 1'b1, 8'h00);
    run(6);

    begin_test("async_reset");
    run(9);
    @(negedge clk);
    #2;
    active = 1'b0;
    en     = 1'b0;
    load   = 1'b0;
    rst_n  = 1'b0;
    #1;
    if (state !== 8'h01) flag("state:01_as_soon_as_rst_n_falls", $sformatf("state:%02h", state));
    @(posedge clk);
    #1;
    rst_n  = 1'b1;
    model  = 8'h01;
    active = 1'b1;
    run(5);

    begin_test("random_controls");
    repeat (600) begin
      logic [7:0] s;
      s = ($urandom_range(7) == 0) ? 8'h00 : 8'($urandom);
      drive($urandom_range(3) != 0, $urandom_range(19) == 0, s);
    end

    @(negedge clk);
    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    $display("DONE");
    $finish;
  end

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
  end
endmodule
