// Hidden testbench for clk_div. Runs with N = 2, 3, 4, 5 and 7. clk has a period of 10 time units,
// so every clk_out period must be 10*N units long and high for exactly 5*N units.
module tb_clk_div_checker #(
  parameter int    N   = 3,
  parameter string TAG = "n3"
) (
  output logic finished
);
  logic clk = 1'b0;
  logic rst_n = 1'b0;
  logic clk_out;
  int   cycle = 0;

  clk_div #(.N(N)) dut (.clk(clk), .rst_n(rst_n), .clk_out(clk_out));

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  bit       recording = 1'b0;
  longint   rises [$];
  longint   falls [$];
  string    cur;
  string    order [$];
  string    first_fail [string];

  always @(posedge clk_out) if (recording) rises.push_back($time);
  always @(negedge clk_out) if (recording) falls.push_back($time);

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  task automatic begin_test(string name);
    rst_n = 1'b0;
    cur = {TAG, "_", name};
    order.push_back(cur);
    repeat (3) begin
      @(negedge clk);
      if (clk_out !== 1'b0) flag("clk_out:0_in_reset", $sformatf("clk_out:%b", clk_out));
      @(posedge clk);
      #1;
      if (clk_out !== 1'b0) flag("clk_out:0_in_reset", $sformatf("clk_out:%b", clk_out));
    end
    @(negedge clk) rst_n = 1'b1;
  endtask

  // Record `periods` full periods after a warm-up and check every period and high time.
  task automatic measure(int periods);
    rises.delete();
    falls.delete();
    recording = 1'b1;
    repeat (2 * N + 1) @(posedge clk);
    if (rises.size() == 0) flag($sformatf("clk_out_rising_within_%0d_cycles", 2 * N), "no_rising_edge");
    rises.delete();
    falls.delete();
    repeat ((periods + 1) * N + 1) @(posedge clk);
    recording = 1'b0;
    if (rises.size() < periods + 1) begin
      flag($sformatf("rising_edges:%0d", periods + 1), $sformatf("rising_edges:%0d", rises.size()));
      return;
    end
    for (int i = 1; i < rises.size(); i++)
      if (rises[i] - rises[i-1] != 10 * N) flag($sformatf("period:%0d", 10 * N), $sformatf("period:%0d", rises[i] - rises[i-1]));
    for (int i = 0; i + 1 < rises.size(); i++) begin
      int nf;
      longint high;
      nf = 0;
      high = -1;
      foreach (falls[j]) if (falls[j] > rises[i] && falls[j] < rises[i+1]) begin
        nf++;
        high = falls[j] - rises[i];
      end
      if (nf != 1) flag("one_falling_edge_per_period", $sformatf("falling_edges:%0d", nf));
      else if (high != 5 * N) flag($sformatf("high_time:%0d", 5 * N), $sformatf("high_time:%0d", high));
    end
  endtask

  initial begin
    finished = 1'b0;

    begin_test("period_and_duty");
    measure(12);

    begin_test("reset_mid_run");
    measure(3);
    repeat ($urandom_range(N)) @(posedge clk);
    begin_test("restart_after_reset");
    measure(8);

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic f2, f3, f4, f5, f7;

  tb_clk_div_checker #(.N(2), .TAG("n2")) c2 (.finished(f2));
  tb_clk_div_checker #(.N(3), .TAG("n3")) c3 (.finished(f3));
  tb_clk_div_checker #(.N(4), .TAG("n4")) c4 (.finished(f4));
  tb_clk_div_checker #(.N(5), .TAG("n5")) c5 (.finished(f5));
  tb_clk_div_checker #(.N(7), .TAG("n7")) c7 (.finished(f7));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f2 === 1'b1 && f3 === 1'b1 && f4 === 1'b1 && f5 === 1'b1 && f7 === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
