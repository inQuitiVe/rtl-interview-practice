// Hidden testbench for jtag_tap_regs with IDCODE_VALUE = 32'h5A3C_96E1.
// tck has a period of 20: falling edges at 0, 20, ..., rising edges at 10, 30, ...
// tms and tdi change 2 units after a falling edge. A model follows the statement: at each rising edge it
// moves the state and captures, shifts or updates the registers; at each falling edge it sets tdo_en and
// tdo. Every output is checked 1 unit after each edge, 1 unit after tms and tdi change, and 1 unit after
// trst_n changes (trst_n changes 6 units after an edge, never at one). tdo is only checked while tdo_en
// should be 1.
module tb;
  localparam logic [31:0] IDV       = 32'h5A3C_96E1;
  localparam logic [3:0]  IR_IDCODE = 4'b0001;
  localparam logic [3:0]  IR_BYPASS = 4'b1111;

  localparam logic [3:0] TLR = 4'd0,  RTI = 4'd1,  SDR = 4'd2,  CDR = 4'd3,
                         SHD = 4'd4,  E1D = 4'd5,  PD  = 4'd6,  E2D = 4'd7,
                         UD  = 4'd8,  SIR = 4'd9,  CIR = 4'd10, SHI = 4'd11,
                         E1I = 4'd12, PI  = 4'd13, E2I = 4'd14, UI  = 4'd15;

  logic       tck = 1'b0;
  logic       trst_n = 1'b0;
  logic       tms = 1'b0;
  logic       tdi = 1'b0;
  logic       tdo, tdo_en;
  logic [3:0] state, ir;
  int         cycle = 0;

  jtag_tap_regs #(.IDCODE_VALUE(IDV)) dut (
    .tck(tck), .trst_n(trst_n), .tms(tms), .tdi(tdi),
    .tdo(tdo), .tdo_en(tdo_en), .state(state), .ir(ir)
  );

  always #10 tck = ~tck;
  always @(posedge tck) cycle <= cycle + 1;

  bit          active = 1'b0;
  int          idle_tdi = -1;  // tdi outside shifted bits: -1 random, else this value
  logic [3:0]  st_m, ir_m, irsr_m;
  logic [31:0] idsr_m;
  logic        byp_m, tdo_m, tdoen_m;
  string       cur;
  string       order [$];
  string       first_fail [string];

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

  // Model of one rising edge with trst_n = 1: actions by the state before the edge, then the move.
  function automatic void rise(logic [3:0] from, logic t, logic d);
    case (from)
      CIR: irsr_m = 4'b0001;
      SHI: irsr_m = {d, irsr_m[3:1]};
      UI:  ir_m   = irsr_m;
      CDR: if (ir_m == IR_IDCODE) idsr_m = IDV;                  else byp_m = 1'b0;
      SHD: if (ir_m == IR_IDCODE) idsr_m = {d, idsr_m[31:1]};    else byp_m = d;
      default: ;
    endcase
    st_m = next_state(from, t);
    if (st_m == TLR) ir_m = IR_IDCODE;
  endfunction

  function automatic void reset_model();
    st_m    = TLR;
    ir_m    = IR_IDCODE;
    tdoen_m = 1'b0;
  endfunction

  // Compares every output with the model. sctx describes the moment for state and ir, octx for tdo_en and tdo.
  task automatic check(string sctx, string octx);
    if (state !== st_m)                flag({show(st_m), "_", sctx}, show(state));
    else if (ir !== ir_m)              flag($sformatf("ir:%b_in_%s_%s", ir_m, sname(st_m), sctx), $sformatf("ir:%b", ir));
    else if (tdo_en !== tdoen_m)       flag($sformatf("tdo_en:%b_%s", tdoen_m, octx), $sformatf("tdo_en:%b", tdo_en));
    else if (tdoen_m && tdo !== tdo_m) flag($sformatf("tdo:%b_%s", tdo_m, octx), $sformatf("tdo:%b", tdo));
  endtask

  always @(posedge tck) begin
    logic       t, d, r;
    logic [3:0] from;
    t    = tms;
    d    = tdi;
    r    = trst_n;
    from = st_m;
    if (active) begin
      if (r) rise(from, t, d);
      #1;
      if (r) check($sformatf("from_%s_with_tms=%b", sname(from), t), "unchanged_at_rising_edge");
      else   check("while_trst_n=0", "while_trst_n=0");
    end
  end

  always @(negedge tck) begin
    logic r;
    r = trst_n;
    if (active) begin
      if (r) begin
        tdoen_m = (st_m == SHI) || (st_m == SHD);
        if (st_m == SHI)      tdo_m = irsr_m[0];
        else if (st_m == SHD) tdo_m = (ir_m == IR_IDCODE) ? idsr_m[0] : byp_m;
      end
      #1;
      if (r) check("unchanged_at_falling_edge", {"after_falling_edge_in_", sname(st_m)});
      else   check("while_trst_n=0", "while_trst_n=0");
    end
  end

  // Sets tms and tdi for the next rising edge: they change 2 units after the falling edge before it.
  task automatic cyc(logic t, logic d);
    @(negedge tck);
    #2;
    tms = t;
    tdi = d;
    #1;
    if (active) check("unchanged_when_tms_tdi_change", "unchanged_when_tms_tdi_change");
  endtask

  task automatic step(logic t);
    cyc(t, (idle_tdi < 0) ? 1'($urandom_range(1)) : 1'(idle_tdi));
  endtask

  task automatic walk(string s);
    for (int i = 0; i < s.len(); i++) step(s[i] == "1");
  endtask

  // IR scan from RUN_TEST_IDLE back to RUN_TEST_IDLE: shifts instr in, bit 0 first.
  // pause_after = k > 0 pauses in PAUSE_IR after the k-th bit.
  task automatic ir_scan(logic [3:0] instr, int pause_after = 0);
    walk("1100");                             // SELECT_DR_SCAN, SELECT_IR_SCAN, CAPTURE_IR, SHIFT_IR
    for (int i = 0; i < 4; i++) begin
      if (i == 3) cyc(1'b1, instr[i]);        // last bit, on to EXIT1_IR
      else if (i + 1 == pause_after) begin
        cyc(1'b1, instr[i]);                  // EXIT1_IR
        walk("00");                           // PAUSE_IR, held
        walk("10");                           // EXIT2_IR, back to SHIFT_IR
      end else cyc(1'b0, instr[i]);
    end
    walk("10");                               // UPDATE_IR, RUN_TEST_IDLE
  endtask

  // DR scan from RUN_TEST_IDLE back to RUN_TEST_IDLE: shifts n bits of data in, bit 0 first.
  // pause_every = k > 0 pauses in PAUSE_DR for pause_len cycles after every k bits.
  task automatic dr_scan(int n, logic [63:0] data, int pause_every = 0, int pause_len = 2);
    walk("100");                              // SELECT_DR_SCAN, CAPTURE_DR, SHIFT_DR
    for (int i = 0; i < n; i++) begin
      if (i == n - 1) cyc(1'b1, data[i]);     // last bit, on to EXIT1_DR
      else if (pause_every > 0 && (i + 1) % pause_every == 0) begin
        cyc(1'b1, data[i]);                   // EXIT1_DR
        repeat (pause_len) step(1'b0);        // PAUSE_DR
        walk("10");                           // EXIT2_DR, back to SHIFT_DR
      end else cyc(1'b0, data[i]);
    end
    walk("10");                               // UPDATE_DR, RUN_TEST_IDLE
  endtask

  function automatic logic [63:0] rand64();
    return {$urandom, $urandom};
  endfunction

  // Changes trst_n 6 units after the next rising edge (late = 1) or the next falling edge (late = 0),
  // so 4 units before the edge that follows. Every output is checked 1 unit later.
  task automatic set_trst(logic v, bit late);
    if (late) @(posedge tck);
    else      @(negedge tck);
    #6;
    trst_n = v;
    if (!v) reset_model();
    #1;
    if (active) begin
      if (v) check("after_trst_n_rises", "after_trst_n_rises");
      else   check("as_soon_as_trst_n_falls", "as_soon_as_trst_n_falls");
    end
  endtask

  task automatic begin_test(string name);
    active   = 1'b0;
    idle_tdi = -1;
    @(negedge tck);
    #6;
    trst_n = 1'b0;
    tms    = 1'b0;
    repeat (2) @(posedge tck);
    #1;
    cur = name;
    order.push_back(cur);
    reset_model();
    irsr_m = 'x;  // never used before a capture
    idsr_m = 'x;
    byp_m  = 'x;
    check("while_trst_n=0", "while_trst_n=0");
    #5;  // released 6 units after a rising edge
    trst_n = 1'b1;
    active = 1'b1;
    #1;
    check("after_trst_n_rises", "after_trst_n_rises");
  endtask

  initial begin
    logic [3:0] instr;
    int         hold;

    process::self().srandom(32'd20261210);  // fixed seed: every run drives the same sequence
    $dumpfile("wave.vcd");
    $dumpvars;

    begin_test("idcode_after_reset");
    step(1'b0);                               // RUN_TEST_IDLE
    dr_scan(32, rand64());                    // tdo gives IDCODE_VALUE, bit 0 first
    step(1'b0);

    begin_test("ir_capture_pattern");
    step(1'b0);
    ir_scan(IR_IDCODE);                       // tdo gives 1, 0, 0, 0 while the new instruction goes in
    ir_scan(4'b1010);
    ir_scan(IR_BYPASS);
    step(1'b0);

    begin_test("bypass_one_bit_delay");
    idle_tdi = 1;                             // tdi is 1 before each shift: the first bit out must be the captured 0
    step(1'b0);
    ir_scan(IR_BYPASS);
    dr_scan(24, 64'h0000_0000_00C5_3A96);
    dr_scan(1, 64'h1);
    dr_scan(16, rand64());
    step(1'b0);

    begin_test("unknown_instruction_bypass");
    step(1'b0);
    ir_scan(4'b0110);
    dr_scan(12, rand64());
    ir_scan(4'b0000);
    dr_scan(8, rand64());
    ir_scan(4'b1110);
    dr_scan(8, rand64());
    ir_scan(4'b0011);
    dr_scan(8, rand64());

    begin_test("idcode_after_bypass");
    step(1'b0);
    ir_scan(IR_BYPASS);
    dr_scan(6, rand64());
    ir_scan(IR_IDCODE);
    dr_scan(40, rand64());                    // 32 IDCODE bits, then the first 8 bits shifted in

    begin_test("tdo_only_at_falling_edges");
    step(1'b0);
    ir_scan(IR_BYPASS);
    dr_scan(20, 64'h0000_0000_000A_AAAA);     // alternating bits: tdo changes at almost every falling edge
    ir_scan(IR_IDCODE);
    dr_scan(32, rand64());

    begin_test("tdo_en_only_in_shift");
    walk("100101010011110101001110010110111");  // visits all 16 states, back to TEST_LOGIC_RESET
    step(1'b0);
    ir_scan(IR_BYPASS);
    walk("1001010011");                       // the same DR states through the BYPASS register

    begin_test("pause_mid_shift");
    step(1'b0);
    dr_scan(32, rand64(), 10, 3);             // IDCODE with a pause after every 10 bits
    ir_scan(IR_BYPASS, 2);                    // pause after 2 bits of the instruction
    dr_scan(12, rand64(), 4, 1);
    ir_scan(IR_IDCODE, 1);
    dr_scan(32, rand64(), 7, 2);

    begin_test("trst_mid_scan");
    step(1'b0);
    ir_scan(IR_BYPASS);
    walk("100");                              // SHIFT_DR through BYPASS
    walk("0000");
    set_trst(1'b0, 1'b0);                     // state, ir and tdo_en reset at once
    walk("01");
    set_trst(1'b1, 1'b1);
    step(1'b0);
    dr_scan(32, rand64());                    // the reset selected IDCODE again
    ir_scan(IR_BYPASS);
    walk("110000");                           // halfway through an IR scan
    set_trst(1'b0, 1'b1);
    set_trst(1'b1, 1'b1);
    step(1'b0);
    dr_scan(32, rand64());

    begin_test("tlr_restores_idcode");
    step(1'b0);
    ir_scan(IR_BYPASS);
    walk("111");                              // SELECT_DR_SCAN, SELECT_IR_SCAN, TEST_LOGIC_RESET
    walk("11");                               // held in TEST_LOGIC_RESET
    step(1'b0);
    dr_scan(32, rand64());
    ir_scan(4'b0101);
    walk("0100");                             // SHIFT_DR
    walk("11111");                            // five tms = 1 edges
    step(1'b0);
    dr_scan(32, rand64());

    begin_test("random_scans");
    step(1'b0);
    repeat (60) begin
      case ($urandom_range(5))
        0, 1: begin
          case ($urandom_range(9))
            0, 1, 2, 3: instr = IR_IDCODE;
            4, 5, 6:    instr = IR_BYPASS;
            default:    instr = 4'($urandom);
          endcase
          ir_scan(instr, $urandom_range(3));
        end
        2, 3: dr_scan($urandom_range(1, 40), rand64(),
                      ($urandom_range(1) == 1) ? $urandom_range(1, 12) : 0, $urandom_range(1, 3));
        4: begin
          repeat ($urandom_range(1, 8)) step(1'($urandom_range(1)));
          walk("11111");
          step(1'b0);
        end
        default: begin
          walk("100");                        // into SHIFT_DR, then reset in the middle of the scan
          repeat ($urandom_range(0, 5)) step(1'b0);
          hold = $urandom_range(0, 2);
          set_trst(1'b0, 1'($urandom_range(1)));
          repeat (hold) step(1'($urandom_range(1)));
          set_trst(1'b1, 1'($urandom_range(1)));
          step(1'b0);
        end
      endcase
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
