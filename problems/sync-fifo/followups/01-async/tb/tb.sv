// Hidden testbench for async_fifo (DEPTH=16, WIDTH=8).
// The two clocks are unrelated; the read clock speeds up halfway through.
// Each side drives on its own falling edge and decides acceptance from its own status flag.
// A shared queue model holds the true contents; status may lag (pessimistic) but must never
// allow an overflow or an underflow, every read must return the oldest entry, and both sides
// must keep making progress.
module tb;
  localparam int WIDTH = 8;
  localparam int DEPTH = 16;

  logic             wclk = 1'b0, rclk = 1'b0;
  logic             wrst_n = 1'b0, rrst_n = 1'b0;
  logic             wr_en = 1'b0, rd_en = 1'b0;
  logic [WIDTH-1:0] wr_data = '0;
  logic             full, empty;
  logic [WIDTH-1:0] rd_data;

  async_fifo #(.WIDTH(WIDTH), .DEPTH(DEPTH)) dut (
    .wclk(wclk), .wrst_n(wrst_n), .wr_en(wr_en), .wr_data(wr_data), .full(full),
    .rclk(rclk), .rrst_n(rrst_n), .rd_en(rd_en), .rd_data(rd_data), .empty(empty)
  );

  int whalf = 5;  // write clock period 10
  int rhalf = 7;  // read clock period 14, later 6
  always #(whalf) wclk = ~wclk;
  always #(rhalf) rclk = ~rclk;

  int wcyc = 0, rcyc = 0;
  always @(posedge wclk) wcyc <= wcyc + 1;
  always @(posedge rclk) rcyc <= rcyc + 1;

  logic [WIDTH-1:0] model [$];
  string            first_fail [string];

  function automatic void flag(string test, int cyc, string expected, string got);
    if (!first_fail.exists(test)) first_fail[test] = $sformatf("cycle=%0d expected=%s got=%s", cyc, expected, got);
  endfunction

  function automatic void report(string test);
    if (first_fail.exists(test)) $display("TEST %s FAIL %s", test, first_fail[test]);
    else $display("TEST %s PASS", test);
  endfunction

  // Traffic generators
  bit writing = 1'b0, reading = 1'b0;
  int wr_pct = 0, rd_pct = 0;
  int n_wr = 0, n_rd = 0;
  bit seen_full = 1'b0, seen_empty = 1'b0;
  bit w_acc = 1'b0, r_acc = 1'b0;

  always @(negedge wclk) begin
    if (wrst_n) begin
      wr_en   = writing && ($urandom_range(99) < wr_pct);
      wr_data = WIDTH'($urandom);
      w_acc   = wr_en && (full === 1'b0);
      if (full === 1'b1) seen_full = 1'b1;
    end
  end

  always @(posedge wclk) begin
    if (w_acc) begin
      if (model.size() >= DEPTH) flag("no_overflow", wcyc, $sformatf("occupancy:<%0d", DEPTH), $sformatf("occupancy:%0d", model.size()));
      else model.push_back(wr_data);
      n_wr++;
    end
  end

  always @(negedge rclk) begin
    if (rrst_n) begin
      rd_en = reading && ($urandom_range(99) < rd_pct);
      r_acc = rd_en && (empty === 1'b0);
      if (empty === 1'b1) seen_empty = 1'b1;
    end
  end

  always @(posedge rclk) begin
    logic [WIDTH-1:0] exp;
    bit               check;
    check = 1'b0;
    if (r_acc) begin
      if (model.size() == 0) flag("no_underflow", rcyc, "occupancy:>0", "occupancy:0");
      else begin
        exp   = model.pop_front();
        check = 1'b1;
      end
      n_rd++;
    end
    #1;
    if (check && rd_data !== exp) flag("data_order", rcyc, $sformatf("rd_data:0x%02h", exp), $sformatf("rd_data:0x%02h", rd_data));
  end

  initial begin
    int wr_a, rd_a;
    $dumpfile("wave.vcd");
    $dumpvars;

    repeat (3) @(posedge rclk);
    fork
      @(negedge wclk) wrst_n = 1'b1;
      @(negedge rclk) rrst_n = 1'b1;
    join
    @(negedge rclk);
    if (empty !== 1'b1) flag("reset_state", rcyc, "empty:1", $sformatf("empty:%b", empty));
    @(negedge wclk);
    if (full !== 1'b0) flag("reset_state", wcyc, "full:0", $sformatf("full:%b", full));

    // Phase A: fast writer, slow reader -> the FIFO must fill up and keep flowing.
    seen_full = 1'b0;
    wr_pct = 90; rd_pct = 40; writing = 1'b1; reading = 1'b1;
    repeat (600) @(posedge wclk);
    if (!seen_full) flag("progress_slow_reader", wcyc, "full_seen:1", "full_seen:0");
    if (n_wr < 100) flag("progress_slow_reader", wcyc, "writes:>=100", $sformatf("writes:%0d", n_wr));
    if (n_rd < 100) flag("progress_slow_reader", wcyc, "reads:>=100", $sformatf("reads:%0d", n_rd));
    wr_a = n_wr; rd_a = n_rd;

    // Phase B: the read clock speeds up and reads eagerly -> the FIFO must run dry and keep flowing.
    @(negedge rclk) rhalf = 3;
    seen_empty = 1'b0;
    wr_pct = 30; rd_pct = 90;
    repeat (600) @(posedge wclk);
    if (!seen_empty) flag("progress_fast_reader", rcyc, "empty_seen:1", "empty_seen:0");
    if (n_wr - wr_a < 100) flag("progress_fast_reader", wcyc, "writes:>=100", $sformatf("writes:%0d", n_wr - wr_a));
    if (n_rd - rd_a < 100) flag("progress_fast_reader", rcyc, "reads:>=100", $sformatf("reads:%0d", n_rd - rd_a));

    // Phase C: stop writing; everything written must come out.
    writing = 1'b0; rd_pct = 100;
    repeat (60) @(posedge rclk);
    if (model.size() != 0) flag("drains_completely", rcyc, "occupancy:0", $sformatf("occupancy:%0d", model.size()));
    @(negedge rclk);
    if (empty !== 1'b1) flag("drains_completely", rcyc, "empty:1", $sformatf("empty:%b", empty));

    report("reset_state");
    report("no_overflow");
    report("no_underflow");
    report("data_order");
    report("progress_slow_reader");
    report("progress_fast_reader");
    report("drains_completely");
    $display("DONE");
    $finish;
  end
endmodule
