// Hidden testbench for clk_switch. Runs with M = 2, 4 and 6. clk0 has a period of 10 time units and
// rises at 5, 15, 25, ...; clk1 = clk0 / M rises at 5, 5 + 10*M, ... and falls 5*M after each rise,
// so every clk1 edge falls on a rising edge of clk0. sel and rst_n change 1 unit after a rising
// edge of clk0. Three monitors run throughout:
// - shape (from each rise of rst_n until its next fall): every high pulse of clk_out starts at a
//   rising edge of clk0 and lasts 5 units (a clk0 high phase), or starts at a rising edge of clk1
//   and lasts 5*M units (a clk1 high phase); every low time lasts at least 5 units;
// - follow: from 3*T0 + 3*T1 after the last rise of rst_n or change of sel, clk_out equals the
//   selected clock 2 units after every clk0 edge;
// - reset: from T1 after rst_n falls until it rises, clk_out is 0.
// Failures report clk0 cycles.
module tb_clk_switch_checker #(
  parameter int    M   = 2,
  parameter string TAG = "m2"
) (
  output logic finished
);
  localparam longint T0       = 10;
  localparam longint T1       = 10 * M;
  localparam longint SETTLE   = 3 * T0 + 3 * T1;
  localparam int     SETTLE_C = 3 + 3 * M;  // SETTLE in clk0 periods

  logic clk0 = 1'b0;
  logic clk1 = 1'b0;
  logic rst_n = 1'b0;
  logic sel = 1'b0;
  logic clk_out;
  int   cycle = 0;

  clk_switch dut (.clk0(clk0), .clk1(clk1), .rst_n(rst_n), .sel(sel), .clk_out(clk_out));

  initial forever begin
    #5 clk0 = 1'b1;
    #5 clk0 = 1'b0;
  end
  initial begin
    #5;
    forever begin
      clk1 = 1'b1;
      #(5 * M) clk1 = 1'b0;
      #(5 * M);
    end
  end
  always @(posedge clk0) cycle <= cycle + 1;

  function automatic bit rise0(longint t);
    return t >= 5 && (t - 5) % T0 == 0;
  endfunction
  function automatic bit rise1(longint t);
    return t >= 5 && (t - 5) % T1 == 0;
  endfunction

  bit     shape_on = 1'b0;
  bit     follow_on = 1'b0;
  bit     quiet_on = 1'b0;
  longint follow_at = 0;
  longint rise_t = -1;
  longint fall_t = -1;
  string  cur;
  string  order [$];
  string  first_fail [string];

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  always @(posedge clk_out) begin
    if (quiet_on) flag("clk_out:0_in_reset", "clk_out:1");
    if (shape_on) begin
      if (!rise0($time)) flag("clk_out_rises_only_at_a_clock_rising_edge", "clk_out_rose_between_clock_edges");
      else if (fall_t >= 0 && $time - fall_t < 5) flag("low_time>=5", $sformatf("low_time:%0d", $time - fall_t));
      rise_t = $time;
    end
  end

  always @(negedge clk_out) begin
    longint high;
    if (shape_on && rise_t >= 0) begin
      high = $time - rise_t;
      if (!(high == 5 || (rise1(rise_t) && high == 5 * M)))
        flag($sformatf("high_time:5_(clk0)_or_%0d_(clk1)", 5 * M), $sformatf("high_time:%0d", high));
    end
    if (shape_on) fall_t = $time;
  end

  always @(clk0) begin
    logic want;
    #2;
    if (follow_on && $time >= follow_at) begin
      want = sel ? clk1 : clk0;
      if (clk_out !== want) flag($sformatf("clk_out:%b_(following_clk%0d)", want, sel), $sformatf("clk_out:%b", clk_out));
    end
  end

  // Returns 1 unit after the n-th next rising edge of clk0: the moments sel and rst_n may change.
  task automatic step(int n);
    repeat (n) @(posedge clk0);
    #1;
  endtask

  // Returns 1 unit after the next rising edge of clk0 that is `phase` clk0 periods into a clk1 period.
  task automatic align(int phase);
    forever begin
      @(posedge clk0);
      if ((($time - 5) / T0) % M == phase) break;
    end
    #1;
  endtask

  task automatic change_sel(bit v);
    if (v != sel) begin
      sel = v;
      follow_at = $time + SETTLE;
    end
  endtask

  // Holds rst_n low for 3*T1 and releases it with sel = s. Called 1 unit after a rising edge of clk0.
  task automatic do_reset(bit s);
    shape_on = 1'b0;
    follow_on = 1'b0;
    rst_n = 1'b0;
    #(T1);
    quiet_on = 1'b1;
    if (clk_out !== 1'b0) flag("clk_out:0_in_reset", $sformatf("clk_out:%b", clk_out));
    step(M);
    sel = s;
    step(M);
    quiet_on = 1'b0;
    rise_t = -1;
    fall_t = -1;
    rst_n = 1'b1;
    shape_on = 1'b1;
    follow_on = 1'b1;
    follow_at = $time + SETTLE;
  endtask

  task automatic begin_test(string name, bit s);
    cur = {TAG, "_", name};
    order.push_back(cur);
    do_reset(s);
  endtask

  initial begin
    finished = 1'b0;
    step(1);

    begin_test("start_on_clk0", 1'b0);
    step(SETTLE_C + 4 * M);

    begin_test("start_on_clk1", 1'b1);
    step(SETTLE_C + 4 * M);

    begin_test("switch_to_clk1", 1'b0);
    step(SETTLE_C + M);
    align($urandom_range(M - 1));
    change_sel(1'b1);
    step(SETTLE_C + 4 * M);

    begin_test("switch_to_clk0", 1'b1);
    step(SETTLE_C + M);
    align($urandom_range(M - 1));
    change_sel(1'b0);
    step(SETTLE_C + 4 * M);

    // Both directions, starting at every clk0 rising edge within a clk1 period.
    begin_test("switch_at_every_phase", 1'b0);
    step(SETTLE_C);
    for (int j = 0; j < M; j++) begin
      align(j);
      change_sel(1'b1);
      step(SETTLE_C + M);
      align(j);
      change_sel(1'b0);
      step(SETTLE_C + M);
    end

    // sel turns back d clk0 periods into a switch, in both directions.
    begin_test("change_of_mind", 1'b0);
    step(SETTLE_C);
    for (int d = 1; d <= M + 1; d++) begin
      change_sel(1'b1);
      step(d);
      change_sel(1'b0);
      step(SETTLE_C + M);
      change_sel(1'b1);
      step(SETTLE_C + M);
      change_sel(1'b0);
      step(d);
      change_sel(1'b1);
      step(SETTLE_C + M);
      change_sel(1'b0);
      step(SETTLE_C + M);
    end

    begin_test("reset_during_switch", 1'b0);
    step(SETTLE_C);
    change_sel(1'b1);
    step(1 + $urandom_range(M));
    do_reset(1'b0);
    step(SETTLE_C + 4 * M);

    begin_test("random_switching", 1'($urandom_range(1)));
    for (int i = 0; i < 80; i++) begin
      step(1 + $urandom_range(SETTLE_C + 2 * M));
      change_sel(1'($urandom_range(1)));
    end
    step(SETTLE_C + 4 * M);

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic f2, f4, f6;

  tb_clk_switch_checker #(.M(2), .TAG("m2")) c2 (.finished(f2));
  tb_clk_switch_checker #(.M(4), .TAG("m4")) c4 (.finished(f4));
  tb_clk_switch_checker #(.M(6), .TAG("m6")) c6 (.finished(f6));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f2 === 1'b1 && f4 === 1'b1 && f6 === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
