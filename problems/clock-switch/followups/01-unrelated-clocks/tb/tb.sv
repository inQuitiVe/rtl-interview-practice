// Hidden testbench for clk_switch_async. Five clock pairs run side by side: clk1 faster, clk1 much
// faster, clk1 slower, clk1 much slower, and similar speeds. clk0 edges fall on multiples of 4
// time units and clk1 edges on 1 mod 4, so the clocks never switch together; sel and rst_n change
// on 2 mod 4, never with a clock edge. Three monitors run throughout:
// - shape (from each rise of rst_n until its next fall): every high pulse of clk_out starts at a
//   rising edge of clk0 or clk1 and lasts exactly that clock's high phase; every low time lasts at
//   least the shorter high phase;
// - follow: from 4*T0 + 4*T1 after the last rise of rst_n or change of sel, clk_out equals the
//   selected clock at every 3 mod 4 time unit;
// - reset: from one period of the slower clock after rst_n falls until it rises, clk_out is 0.
// Failures report clk0 cycles.
module tb_clk_switch_async_checker #(
  parameter int    H0   = 20,  // clk0 half period (a multiple of 4); clk0 edges at k*H0
  parameter int    H1   = 8,   // clk1 half period (a multiple of 4)
  parameter int    OFF1 = 5,   // first clk1 edge (1 mod 4); clk1 edges at OFF1 + k*H1
  parameter string TAG  = "a"
) (
  output logic finished
);
  localparam longint T0     = 2 * H0;
  localparam longint T1     = 2 * H1;
  localparam longint TS     = (T0 > T1) ? T0 : T1;  // the slower period
  localparam longint HMIN   = (H0 < H1) ? H0 : H1;
  localparam longint SETTLE = 4 * T0 + 4 * T1;

  logic clk0 = 1'b0;
  logic clk1 = 1'b0;
  logic rst_n = 1'b0;
  logic sel = 1'b0;
  logic clk_out;
  int   cycle = 0;

  clk_switch_async dut (.clk0(clk0), .clk1(clk1), .rst_n(rst_n), .sel(sel), .clk_out(clk_out));

  initial forever #H0 clk0 = ~clk0;
  initial begin
    #OFF1;
    forever begin
      clk1 = ~clk1;
      #H1;
    end
  end
  always @(posedge clk0) cycle <= cycle + 1;

  function automatic bit rise0(longint t);
    return t > 0 && t % H0 == 0 && (t / H0) % 2 == 1;
  endfunction
  function automatic bit rise1(longint t);
    return t >= OFF1 && (t - OFF1) % H1 == 0 && ((t - OFF1) / H1) % 2 == 0;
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
      if (!rise0($time) && !rise1($time)) flag("clk_out_rises_only_at_a_clock_rising_edge", "clk_out_rose_between_clock_edges");
      else if (fall_t >= 0 && $time - fall_t < HMIN) flag($sformatf("low_time>=%0d", HMIN), $sformatf("low_time:%0d", $time - fall_t));
      rise_t = $time;
    end
  end

  always @(negedge clk_out) begin
    longint high;
    if (shape_on && rise_t >= 0) begin
      high = $time - rise_t;
      if (!((rise0(rise_t) && high == H0) || (rise1(rise_t) && high == H1)))
        flag($sformatf("high_time:%0d_(clk0)_or_%0d_(clk1)", H0, H1), $sformatf("high_time:%0d", high));
    end
    if (shape_on) fall_t = $time;
  end

  initial begin
    logic want;
    #3;
    forever begin
      if (follow_on && $time >= follow_at) begin
        want = sel ? clk1 : clk0;
        if (clk_out !== want) flag($sformatf("clk_out:%b_(following_clk%0d)", want, sel), $sformatf("clk_out:%b", clk_out));
      end
      #4;
    end
  end

  // Every wait is a multiple of 4, so sel and rst_n always change on 2 mod 4.
  task automatic wait4(longint units);
    #(4 * ((units + 3) / 4));
  endtask

  task automatic change_sel(bit v);
    if (v != sel) begin
      sel = v;
      follow_at = $time + SETTLE;
    end
  endtask

  // Holds rst_n low for 3 periods of the slower clock and releases it with sel = s.
  task automatic do_reset(bit s);
    shape_on = 1'b0;
    follow_on = 1'b0;
    rst_n = 1'b0;
    wait4(TS);
    quiet_on = 1'b1;
    if (clk_out !== 1'b0) flag("clk_out:0_in_reset", $sformatf("clk_out:%b", clk_out));
    wait4(TS);
    sel = s;
    wait4(TS);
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

  // A hold that lets the switch finish and then checks the selected clock for a while.
  task automatic hold();
    wait4(SETTLE + 2 * TS + 4 * $urandom_range(TS / 4));
  endtask

  initial begin
    finished = 1'b0;
    #2;

    begin_test("start_on_clk0", 1'b0);
    hold();

    begin_test("start_on_clk1", 1'b1);
    hold();

    // Each switch starts from a fresh reset, at a different moment relative to both clocks.
    begin_test("switch_to_clk1", 1'b0);
    for (int i = 0; i < 8; i++) begin
      if (i > 0) do_reset(1'b0);
      hold();
      change_sel(1'b1);
      hold();
    end

    begin_test("switch_to_clk0", 1'b1);
    for (int i = 0; i < 8; i++) begin
      if (i > 0) do_reset(1'b1);
      hold();
      change_sel(1'b0);
      hold();
    end

    begin_test("back_and_forth", 1'b0);
    hold();
    for (int i = 0; i < 20; i++) begin
      change_sel(~sel);
      hold();
    end

    begin_test("reset_during_switch", 1'b0);
    hold();
    change_sel(1'b1);
    wait4(4 * $urandom_range(TS / 4));
    do_reset(1'b0);
    hold();

    begin_test("random_switching", 1'($urandom_range(1)));
    for (int i = 0; i < 30; i++) begin
      wait4(SETTLE + 4 * $urandom_range(SETTLE / 4));
      change_sel(1'($urandom_range(1)));
    end
    hold();

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic fa, fb, fc, fd, fe;

  tb_clk_switch_async_checker #(.H0(20), .H1(8),  .OFF1(5),  .TAG("clk1_faster"))      ca (.finished(fa));
  tb_clk_switch_async_checker #(.H0(40), .H1(4),  .OFF1(1),  .TAG("clk1_much_faster")) cb (.finished(fb));
  tb_clk_switch_async_checker #(.H0(8),  .H1(28), .OFF1(9),  .TAG("clk1_slower"))      cc (.finished(fc));
  tb_clk_switch_async_checker #(.H0(4),  .H1(36), .OFF1(13), .TAG("clk1_much_slower")) cd (.finished(fd));
  tb_clk_switch_async_checker #(.H0(12), .H1(16), .OFF1(13), .TAG("similar"))          ce (.finished(fe));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (fa === 1'b1 && fb === 1'b1 && fc === 1'b1 && fd === 1'b1 && fe === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
