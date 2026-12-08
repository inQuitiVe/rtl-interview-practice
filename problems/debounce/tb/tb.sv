// Hidden testbench for debounce. Every test runs with STABLE_CYCLES=4 and STABLE_CYCLES=8.
// btn_in changes on falling edges, half a cycle away from the sampling edge. A monitor checks after
// every rising edge that btn_out only changes to the held input value, between edge S and S+3 of a
// run, and that it has changed by edge S+3. Runs are either shorter than S or longer than S+3.
module tb_debounce_checker #(
  parameter int    S   = 4,
  parameter string TAG = "s4"
) (
  output logic finished
);
  logic clk = 1'b0;
  logic rst_n = 1'b0;
  logic btn_in = 1'b0;
  logic btn_out;
  int   cycle = 0;

  debounce #(.STABLE_CYCLES(S)) dut (.clk(clk), .rst_n(rst_n), .btn_in(btn_in), .btn_out(btn_out));

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  bit    active = 1'b0;
  logic  last_in;   // btn_in as sampled by the last rising edge
  int    run_len;   // rising edges in a row that sampled last_in
  logic  prev_out;
  string cur;
  string order [$];
  string first_fail [string];

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  always @(posedge clk) begin
    logic sampled;
    sampled = btn_in;
    #1;
    if (active) begin
      if (sampled === last_in) run_len++;
      else begin
        last_in = sampled;
        run_len = 1;
      end
      if (btn_out !== prev_out) begin
        if (btn_out !== last_in || run_len < S || run_len > S + 3)
          flag($sformatf("btn_out_change_at_edge_%0d..%0d_of_a_run", S, S + 3), $sformatf("btn_out:%b_at_edge_%0d_of_btn_in:%b", btn_out, run_len, last_in));
      end else if (btn_out !== last_in && run_len > S + 3) begin
        flag($sformatf("btn_out:%b_by_edge_%0d", last_in, S + 3), $sformatf("btn_out:%b", btn_out));
      end
      prev_out = btn_out;
    end
  end

  task automatic begin_test(string name);
    active = 1'b0;
    rst_n  = 1'b0;
    btn_in = 1'b0;
    repeat (2) @(posedge clk);
    #2;
    cur = {TAG, "_", name};
    order.push_back(cur);
    if (btn_out !== 1'b0) flag("btn_out:0", $sformatf("btn_out:%b", btn_out));
    rst_n    = 1'b1;
    last_in  = 1'b0;
    run_len  = S + 4;
    prev_out = 1'b0;
    active   = 1'b1;
  endtask

  // Hold btn_in at v for n rising edges.
  task automatic hold(logic v, int n);
    @(negedge clk);
    btn_in = v;
    repeat (n - 1) @(negedge clk);
  endtask

  task automatic settle(logic v); hold(v, S + 8); endtask

  initial begin
    finished = 1'b0;

    begin_test("reset_state");
    settle(1'b0);

    begin_test("clean_press_release");
    settle(1'b1);
    settle(1'b0);
    settle(1'b1);

    begin_test("short_glitches_ignored");
    for (int len = 1; len < S; len++) begin
      hold(1'b1, len);
      hold(1'b0, S + 6);
    end
    settle(1'b1);
    for (int len = 1; len < S; len++) begin
      hold(1'b0, len);
      hold(1'b1, S + 6);
    end

    begin_test("repeated_bounces_do_not_add_up");
    for (int i = 0; i < 4 * S; i++) begin
      hold(1'b1, S - 1);
      hold(1'b0, 1);
    end
    settle(1'b0);

    begin_test("bouncy_press_and_release");
    hold(1'b1, 1); hold(1'b0, 2); hold(1'b1, 1); hold(1'b0, 1); hold(1'b1, 2); hold(1'b0, 1);
    settle(1'b1);
    hold(1'b0, 2); hold(1'b1, 1); hold(1'b0, 1); hold(1'b1, 2);
    settle(1'b0);

    begin_test("long_hold_no_chatter");
    hold(1'b1, 200);
    hold(1'b0, 200);

    begin_test("random_bounces");
    for (int i = 0; i < 300; i++) begin
      if ($urandom_range(2) == 0) hold(~btn_in, S + 4 + $urandom_range(6));
      else hold(~btn_in, 1 + $urandom_range(S - 2));
    end
    settle(btn_in);

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic f4, f8;

  tb_debounce_checker #(.S(4), .TAG("s4")) c4 (.finished(f4));
  tb_debounce_checker #(.S(8), .TAG("s8")) c8 (.finished(f8));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f4 === 1'b1 && f8 === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
