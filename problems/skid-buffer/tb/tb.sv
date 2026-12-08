// Hidden testbench for skid_buffer (WIDTH=8). Inputs change on falling edges. Before setting the
// cycle's real inputs, the driver first applies the opposite values and checks that no output moves
// (no combinational path), then applies the real values and checks again. A monitor samples both
// ports at each rising edge, as the DUT does, and checks order, exactly-once delivery, output
// stability while stalled, and (in the streaming test) one transfer per cycle.
module tb;
  logic       clk = 1'b0;
  logic       rst_n = 1'b0;
  logic       in_valid = 1'b0;
  logic [7:0] in_data = '0;
  logic       in_ready;
  logic       out_valid;
  logic       out_ready = 1'b0;
  logic [7:0] out_data;
  int         cycle = 0;

  skid_buffer #(.WIDTH(8)) dut (
    .clk(clk), .rst_n(rst_n), .in_valid(in_valid), .in_ready(in_ready), .in_data(in_data),
    .out_valid(out_valid), .out_ready(out_ready), .out_data(out_data)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  bit         active = 1'b0;
  bit         full_rate = 1'b0;  // streaming test: expect in_ready and out_valid every cycle
  int         full_rate_skip;    // cycles to ignore at the start of streaming
  logic [7:0] expq [$];
  bit         in_taken;          // the last rising edge took the offered input word
  bit         prev_stall;
  logic [7:0] prev_data;
  string      cur;
  string      order [$];
  string      first_fail [string];

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  // Port monitor: values as the DUT samples them at the rising edge.
  always @(posedge clk) begin
    if (active) begin
      if (in_ready !== 1'b0 && in_ready !== 1'b1) flag("in_ready:0_or_1", $sformatf("in_ready:%b", in_ready));
      if (out_valid !== 1'b0 && out_valid !== 1'b1) flag("out_valid:0_or_1", $sformatf("out_valid:%b", out_valid));
      if (prev_stall && (out_valid !== 1'b1 || out_data !== prev_data))
        flag($sformatf("out_valid:1_out_data:%02h_held_while_stalled", prev_data),
             $sformatf("out_valid:%b_out_data:%02h", out_valid, out_data));
      if (out_valid === 1'b1 && expq.size() == 0) flag("out_valid:0_when_empty", "out_valid:1");
      if (out_valid === 1'b1 && out_ready === 1'b1 && expq.size() != 0) begin
        logic [7:0] e;
        e = expq.pop_front();
        if (out_data !== e) flag($sformatf("out_data:%02h", e), $sformatf("out_data:%02h", out_data));
      end
      prev_stall = (out_valid === 1'b1 && out_ready !== 1'b1);
      prev_data  = out_data;
      in_taken   = (in_valid === 1'b1 && in_ready === 1'b1);
      if (in_taken) expq.push_back(in_data);
      if (full_rate) begin
        if (full_rate_skip > 0) full_rate_skip--;
        else if (in_ready !== 1'b1 || out_valid !== 1'b1)
          flag("in_ready:1_out_valid:1_every_cycle", $sformatf("in_ready:%b_out_valid:%b", in_ready, out_valid));
      end
    end
  end

  task automatic check_outputs_still(logic r, logic v, logic [7:0] d, string when);
    if (in_ready !== r || out_valid !== v || out_data !== d)
      flag($sformatf("outputs_unchanged_%s", when),
           $sformatf("in_ready:%b->%b_out_valid:%b->%b_out_data:%02h->%02h", r, in_ready, v, out_valid, d, out_data));
  endtask

  // One cycle: offer a word if want_valid (keeping an untaken word as the rules require), set
  // out_ready, and probe for combinational paths on the way.
  task automatic cyc(bit want_valid, bit rdy);
    logic       r, v, nv;
    logic [7:0] d, nd;
    @(negedge clk);
    r = in_ready;
    v = out_valid;
    d = out_data;
    if (in_valid && !in_taken) begin
      nv = 1'b1;
      nd = in_data;
    end else begin
      nv = want_valid;
      nd = 8'($urandom);
    end
    if (active) begin
      in_valid  = ~nv;
      out_ready = ~rdy;
      in_data   = ~nd;
      #1;
      check_outputs_still(r, v, d, "when_inputs_change");
    end
    in_valid  = nv;
    out_ready = rdy;
    in_data   = nd;
    if (active) begin
      #1;
      check_outputs_still(r, v, d, "when_inputs_change");
    end
  endtask

  task automatic begin_test(string name);
    active     = 1'b0;
    full_rate  = 1'b0;
    rst_n      = 1'b0;
    in_valid   = 1'b0;
    out_ready  = 1'b0;
    in_taken   = 1'b0;
    prev_stall = 1'b0;
    expq.delete();
    repeat (2) @(posedge clk);
    #1;
    cur = name;
    order.push_back(cur);
    if (out_valid !== 1'b0) flag("out_valid:0_in_reset", $sformatf("out_valid:%b", out_valid));
    rst_n  = 1'b1;
    active = 1'b1;
    repeat (2) @(posedge clk);
    #1;
    if (in_ready !== 1'b1) flag("in_ready:1_within_2_cycles_of_reset", $sformatf("in_ready:%b", in_ready));
  endtask

  // Stop offering words and drain everything out.
  task automatic drain();
    int n;
    n = 0;
    while ((expq.size() != 0 || in_valid) && n < 50) begin
      cyc(1'b0, 1'b1);
      n++;
    end
    repeat (4) cyc(1'b0, 1'b1);
    if (expq.size() != 0) flag("every_word_delivered", $sformatf("%0d_words_missing", expq.size()));
  endtask

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;

    begin_test("reset_state");
    repeat (10) cyc(1'b0, $urandom_range(1));
    drain();

    begin_test("single_word");
    cyc(1'b1, 1'b0);
    repeat (3) cyc(1'b0, 1'b0);
    drain();

    begin_test("streaming_full_rate");
    full_rate      = 1'b1;
    full_rate_skip = 3;
    repeat (100) cyc(1'b1, 1'b1);
    full_rate = 1'b0;
    drain();

    begin_test("stall_and_resume");
    repeat (6) cyc(1'b1, 1'b1);
    repeat (5) cyc(1'b1, 1'b0);
    repeat (10) cyc(1'b1, 1'b1);
    repeat (1) cyc(1'b1, 1'b0);
    repeat (10) cyc(1'b1, 1'b1);
    drain();

    begin_test("alternating_ready");
    repeat (60) cyc(1'b1, cycle % 2);
    drain();

    begin_test("output_held_while_stalled");
    repeat (80) cyc($urandom_range(1), $urandom_range(3) == 0);
    drain();

    begin_test("random_traffic");
    repeat (1000) cyc($urandom_range(9) < 7, $urandom_range(9) < 6);
    drain();

    @(negedge clk);
    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    $display("DONE");
    $finish;
  end
endmodule
