// Hidden testbench for jtag_tap. tck has a period of 20: falling edges at 0, 20, ..., rising edges at 10, 30, ...
// tms changes 2 units after a falling edge; state is checked 1 unit later (it must not follow tms).
// A monitor samples tms and trst_n at each rising edge, advances a model of the transition table, and
// checks state 1 unit after the edge. trst_n changes 6 units after an edge (never at one); state is
// checked 1 unit later, before the next edge.
module tb;
  localparam logic [3:0] TLR = 4'd0,  RTI = 4'd1,  SDR = 4'd2,  CDR = 4'd3,
                         SHD = 4'd4,  E1D = 4'd5,  PD  = 4'd6,  E2D = 4'd7,
                         UD  = 4'd8,  SIR = 4'd9,  CIR = 4'd10, SHI = 4'd11,
                         E1I = 4'd12, PI  = 4'd13, E2I = 4'd14, UI  = 4'd15;

  logic       tck = 1'b0;
  logic       trst_n = 1'b0;
  logic       tms = 1'b0;
  logic [3:0] state;
  int         cycle = 0;

  jtag_tap dut (.tck(tck), .trst_n(trst_n), .tms(tms), .state(state));

  always #10 tck = ~tck;
  always @(posedge tck) cycle <= cycle + 1;

  bit         active = 1'b0;
  logic [3:0] model;
  string      cur;
  string      order [$];
  string      first_fail [string];

  // tms values that lead from TEST_LOGIC_RESET to each state (indexed by code), one per rising edge.
  string path [16] = '{"", "0", "01", "010", "0100", "0101", "01010", "010101",
                       "01011", "011", "0110", "01100", "01101", "011010", "0110101", "011011"};

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  function automatic string sname(logic [3:0] s);
    case (s)
      TLR: return "TEST_LOGIC_RESET";
      RTI: return "RUN_TEST_IDLE";
      SDR: return "SELECT_DR_SCAN";
      CDR: return "CAPTURE_DR";
      SHD: return "SHIFT_DR";
      E1D: return "EXIT1_DR";
      PD:  return "PAUSE_DR";
      E2D: return "EXIT2_DR";
      UD:  return "UPDATE_DR";
      SIR: return "SELECT_IR_SCAN";
      CIR: return "CAPTURE_IR";
      SHI: return "SHIFT_IR";
      E1I: return "EXIT1_IR";
      PI:  return "PAUSE_IR";
      E2I: return "EXIT2_IR";
      UI:  return "UPDATE_IR";
      default: return "unknown";
    endcase
  endfunction

  function automatic string show(logic [3:0] s);
    return $sformatf("state:%0d(%s)", s, sname(s));
  endfunction

  // The transition table of the statement.
  function automatic logic [3:0] next_state(logic [3:0] s, logic t);
    case (s)
      TLR: return t ? TLR : RTI;
      RTI: return t ? SDR : RTI;
      SDR: return t ? SIR : CDR;
      CDR: return t ? E1D : SHD;
      SHD: return t ? E1D : SHD;
      E1D: return t ? UD  : PD;
      PD:  return t ? E2D : PD;
      E2D: return t ? UD  : SHD;
      UD:  return t ? SDR : RTI;
      SIR: return t ? TLR : CIR;
      CIR: return t ? E1I : SHI;
      SHI: return t ? E1I : SHI;
      E1I: return t ? UI  : PI;
      PI:  return t ? E2I : PI;
      E2I: return t ? UI  : SHI;
      default: return t ? SDR : RTI;  // UI
    endcase
  endfunction

  task automatic check(string when);
    if (state !== model) flag({show(model), "_", when}, show(state));
  endtask

  // Model: each rising edge samples tms and trst_n, as the DUT does.
  always @(posedge tck) begin
    logic       t, r;
    logic [3:0] from;
    t    = tms;
    r    = trst_n;
    from = model;
    if (active) begin
      model = r ? next_state(from, t) : TLR;
      #1;
      if (r) check($sformatf("from_%s_with_tms=%b", sname(from), t));
      else   check("while_trst_n=0");
    end
  end

  // Sets tms for the next rising edge: it changes 2 units after the falling edge before it.
  task automatic step(logic t);
    @(negedge tck);
    #2;
    tms = t;
    #1;
    if (active) check("unchanged_when_tms_changes");
  endtask

  task automatic walk(string s);
    for (int i = 0; i < s.len(); i++) step(s[i] == "1");
  endtask

  // Changes trst_n 6 units after the next rising edge (late = 1) or the next falling edge (late = 0),
  // so 4 units before the edge that follows. With check_now, state is checked 1 unit later.
  task automatic set_trst(logic v, bit late, bit check_now);
    if (late) @(posedge tck);
    else      @(negedge tck);
    #6;
    trst_n = v;
    if (!v) model = TLR;
    #1;
    if (active && check_now) check(v ? "after_trst_n_rises" : "as_soon_as_trst_n_falls");
  endtask

  task automatic begin_test(string name);
    active = 1'b0;
    @(negedge tck);
    #6;
    trst_n = 1'b0;
    tms    = 1'b0;
    repeat (2) @(posedge tck);
    #1;
    cur = name;
    order.push_back(cur);
    if (state !== TLR) flag({show(TLR), "_while_trst_n=0"}, show(state));
    #5;  // released 6 units after a rising edge
    trst_n = 1'b1;
    model  = TLR;
    active = 1'b1;
    #1;
    check("after_trst_n_rises");
  endtask

  initial begin
    int hold;

    process::self().srandom(32'd20261210);  // fixed seed: every run drives the same sequence
    $dumpfile("wave.vcd");
    $dumpvars;

    begin_test("reset_async");
    walk("0100");                   // SHIFT_DR
    set_trst(1'b0, 1'b0, 1'b1);     // falls 4 units before a rising edge; checked before that edge
    set_trst(1'b1, 1'b1, 1'b1);
    walk("011011");                 // UPDATE_IR
    set_trst(1'b0, 1'b1, 1'b1);     // falls 6 units after a rising edge
    set_trst(1'b1, 1'b1, 1'b1);
    walk("01010");                  // PAUSE_DR
    set_trst(1'b0, 1'b1, 1'b1);
    set_trst(1'b1, 1'b0, 1'b1);     // a short pulse that spans no rising edge; the next edge
    walk("0110100");                // (tms still 0) leaves TEST_LOGIC_RESET as the table says
    set_trst(1'b0, 1'b0, 1'b1);
    set_trst(1'b1, 1'b1, 1'b1);
    walk("00");

    begin_test("reset_held");
    walk("01100");                  // SHIFT_IR
    set_trst(1'b0, 1'b1, 1'b1);
    walk("00101100");               // tms keeps changing; the state must stay TEST_LOGIC_RESET
    set_trst(1'b1, 1'b1, 1'b1);
    walk("0100011");                // the first edge after release already follows the table

    begin_test("every_transition");
    for (int s = 0; s < 16; s++) begin
      for (int t = 0; t < 2; t++) begin
        walk(path[s]);
        step(1'(t));
        set_trst(1'b0, 1'b1, 1'b0);  // back to TEST_LOGIC_RESET for the next pair
        set_trst(1'b1, 1'b1, 1'b0);
      end
    end

    begin_test("five_ones_from_every_state");
    for (int s = 0; s < 16; s++) begin
      walk(path[s]);
      walk("11111");
      @(posedge tck);
      #2;
      if (state !== TLR) flag({show(TLR), "_after_five_tms=1_from_", sname(4'(s))}, show(state));
    end

    begin_test("dr_scan_path");
    walk("000");                    // RUN_TEST_IDLE, held
    walk("100");                    // SELECT_DR_SCAN, CAPTURE_DR, SHIFT_DR
    walk("0000000");                // shifting
    walk("11");                     // EXIT1_DR, UPDATE_DR
    walk("100");                    // straight into the next scan
    walk("11");
    walk("1011");                   // capture, then exit without shifting
    walk("00");                     // RUN_TEST_IDLE

    begin_test("ir_scan_path");
    walk("0");                      // RUN_TEST_IDLE
    walk("1100");                   // SELECT_DR_SCAN, SELECT_IR_SCAN, CAPTURE_IR, SHIFT_IR
    walk("000");                    // shifting
    walk("11");                     // EXIT1_IR, UPDATE_IR
    walk("1100");                   // straight into the next IR scan
    walk("11");
    walk("110");                    // capture, then exit without shifting
    walk("11");
    walk("0");                      // RUN_TEST_IDLE
    walk("111");                    // SELECT_DR_SCAN, SELECT_IR_SCAN, TEST_LOGIC_RESET

    begin_test("pause_and_resume");
    walk("0100");                   // SHIFT_DR
    walk("00");
    walk("10000");                  // EXIT1_DR, PAUSE_DR held
    walk("10");                     // EXIT2_DR, back to SHIFT_DR
    walk("0");
    walk("1010");                   // a second pause, resumed at once
    walk("101");                    // EXIT1_DR, PAUSE_DR, EXIT2_DR
    walk("10");                     // UPDATE_DR, RUN_TEST_IDLE
    walk("1100");                   // SHIFT_IR
    walk("1000");                   // EXIT1_IR, PAUSE_IR held
    walk("10");                     // EXIT2_IR, back to SHIFT_IR
    walk("1010");
    walk("101");
    walk("10");                     // UPDATE_IR, RUN_TEST_IDLE

    begin_test("random_walk");
    for (int i = 0; i < 2000; i++) begin
      if ($urandom_range(59) == 0) begin
        hold = $urandom_range(3);
        set_trst(1'b0, 1'($urandom_range(1)), 1'b1);
        for (int j = 0; j < hold; j++) step(1'($urandom_range(1)));
        set_trst(1'b1, 1'($urandom_range(1)), 1'b1);
      end
      step(1'($urandom_range(1)));
    end

    @(negedge tck);
    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    $display("DONE");
    $finish;
  end
endmodule
