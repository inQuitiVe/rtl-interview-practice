// Hidden testbench for clk_switch4. Two sets of four unrelated clocks run side by side. Every edge
// of clk[i] falls on i mod 8 time units, so no two clocks switch together; sel and rst_n change on
// 4 mod 8, never with a clock edge. Three monitors run throughout:
// - shape (from each rise of rst_n until its next fall): every high pulse of clk_out starts at a
//   rising edge of some clk[i] and lasts exactly that clock's high phase; every low time lasts at
//   least the shortest high phase;
// - follow: from 8*TS after the last rise of rst_n or change of sel (TS: the slowest period),
//   clk_out equals clk[sel] at every 6 mod 8 time unit;
// - reset: from TS after rst_n falls until it rises, clk_out is 0.
// Failures report cycles of clk[0].
module tb_clk_switch4_checker #(
  parameter int    H0 = 24, parameter int OFF0 = 8,  // clk[i]: half period H (a multiple of 8);
  parameter int    H1 = 8,  parameter int OFF1 = 1,  // edges at OFF + k*H, OFF = i mod 8
  parameter int    H2 = 56, parameter int OFF2 = 2,
  parameter int    H3 = 16, parameter int OFF3 = 3,
  parameter string TAG = "a"
) (
  output logic finished
);
  localparam int     H   [4] = '{H0, H1, H2, H3};
  localparam int     OFF [4] = '{OFF0, OFF1, OFF2, OFF3};
  localparam int     HMAX = (H0 > H1 ? H0 : H1) > (H2 > H3 ? H2 : H3) ? (H0 > H1 ? H0 : H1) : (H2 > H3 ? H2 : H3);
  localparam int     HMIN = (H0 < H1 ? H0 : H1) < (H2 < H3 ? H2 : H3) ? (H0 < H1 ? H0 : H1) : (H2 < H3 ? H2 : H3);
  localparam longint TS     = 2 * HMAX;
  localparam longint SETTLE = 8 * TS;

  logic [3:0] clk = 4'b0000;
  logic       rst_n = 1'b0;
  logic [1:0] sel = 2'd0;
  logic       clk_out;
  int         cycle = 0;

  clk_switch4 dut (.clk(clk), .rst_n(rst_n), .sel(sel), .clk_out(clk_out));

  for (genvar i = 0; i < 4; i++) begin : gen_clk
    initial begin
      #(OFF[i]);
      forever begin
        clk[i] = ~clk[i];
        #(H[i]);
      end
    end
  end
  always @(posedge clk[0]) cycle <= cycle + 1;

  function automatic bit rise_of(int i, longint t);
    return t >= OFF[i] && (t - OFF[i]) % H[i] == 0 && ((t - OFF[i]) / H[i]) % 2 == 0;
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
    bit any;
    if (quiet_on) flag("clk_out:0_in_reset", "clk_out:1");
    if (shape_on) begin
      any = 1'b0;
      for (int i = 0; i < 4; i++) if (rise_of(i, $time)) any = 1'b1;
      if (!any) flag("clk_out_rises_only_at_a_clock_rising_edge", "clk_out_rose_between_clock_edges");
      else if (fall_t >= 0 && $time - fall_t < HMIN) flag($sformatf("low_time>=%0d", HMIN), $sformatf("low_time:%0d", $time - fall_t));
      rise_t = $time;
    end
  end

  always @(negedge clk_out) begin
    longint high;
    bit     ok;
    if (shape_on && rise_t >= 0) begin
      high = $time - rise_t;
      ok = 1'b0;
      for (int i = 0; i < 4; i++) if (rise_of(i, rise_t) && high == H[i]) ok = 1'b1;
      if (!ok) flag("high_time:one_whole_high_phase_of_a_clock", $sformatf("high_time:%0d", high));
    end
    if (shape_on) fall_t = $time;
  end

  initial begin
    #6;
    forever begin
      if (follow_on && $time >= follow_at && clk_out !== clk[sel])
        flag($sformatf("clk_out:%b_(following_clk[%0d])", clk[sel], sel), $sformatf("clk_out:%b", clk_out));
      #8;
    end
  end

  // Every wait is a multiple of 8, so sel and rst_n always change on 4 mod 8.
  task automatic wait8(longint units);
    #(8 * ((units + 7) / 8));
  endtask

  task automatic change_sel(logic [1:0] v);
    if (v != sel) begin
      sel = v;
      follow_at = $time + SETTLE;
    end
  endtask

  // Holds rst_n low for 3*TS and releases it with sel = s.
  task automatic do_reset(logic [1:0] s);
    shape_on = 1'b0;
    follow_on = 1'b0;
    rst_n = 1'b0;
    wait8(TS);
    quiet_on = 1'b1;
    if (clk_out !== 1'b0) flag("clk_out:0_in_reset", $sformatf("clk_out:%b", clk_out));
    wait8(TS);
    sel = s;
    wait8(TS);
    quiet_on = 1'b0;
    rise_t = -1;
    fall_t = -1;
    rst_n = 1'b1;
    shape_on = 1'b1;
    follow_on = 1'b1;
    follow_at = $time + SETTLE;
  endtask

  task automatic begin_test(string name, logic [1:0] s);
    cur = {TAG, "_", name};
    order.push_back(cur);
    do_reset(s);
  endtask

  task automatic hold();
    wait8(SETTLE + 2 * TS + 8 * $urandom_range(TS / 8));
  endtask

  // Visits all 12 ordered pairs of different clocks once each.
  int tour [13] = '{0, 1, 2, 3, 0, 2, 1, 3, 2, 0, 3, 1, 0};

  initial begin
    finished = 1'b0;
    #4;

    begin_test("start_on_each_clock", 2'd0);
    hold();
    for (int i = 1; i < 4; i++) begin
      do_reset(2'(i));
      hold();
    end

    begin_test("every_pair", 2'd0);
    hold();
    for (int k = 1; k < 13; k++) begin
      change_sel(2'(tour[k]));
      hold();
    end

    begin_test("reset_during_switch", 2'd2);
    hold();
    change_sel(2'd1);
    wait8(8 * $urandom_range(TS / 8));
    do_reset(2'd3);
    hold();

    begin_test("random_switching", 2'($urandom_range(3)));
    for (int i = 0; i < 30; i++) begin
      wait8(SETTLE + 8 * $urandom_range(SETTLE / 8));
      change_sel(2'($urandom_range(3)));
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
  logic fa, fb;

  tb_clk_switch4_checker #(.H0(24), .OFF0(8),  .H1(8),  .OFF1(1), .H2(56), .OFF2(2),  .H3(16), .OFF3(3),  .TAG("set_a")) ca (.finished(fa));
  tb_clk_switch4_checker #(.H0(40), .OFF0(16), .H1(16), .OFF1(9), .H2(8),  .OFF2(10), .H3(32), .OFF3(11), .TAG("set_b")) cb (.finished(fb));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (fa === 1'b1 && fb === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
