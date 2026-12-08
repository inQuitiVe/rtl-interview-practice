// Hidden testbench for async_fifo. Every test runs on DEPTH=16, DEPTH=4 and DEPTH=2.
// The two clocks are unrelated; each side drives its inputs on its own falling edge and decides
// acceptance from its own status flag. A shared queue model holds the true contents. Status may lag
// (pessimistic) but must never allow an overflow or an underflow, and every read must return the
// oldest entry. Random numbers come from a private generator, so every run is identical.
module tb_async_fifo_checker #(
  parameter int    DEPTH = 16,
  parameter string TAG   = "d16"
) (
  output logic finished
);
  localparam int WIDTH = 8;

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

  // Half periods; tests change them to move the clock ratio.
  int whalf = 5;
  int rhalf = 7;
  always #(whalf) wclk = ~wclk;
  always #(rhalf) rclk = ~rclk;

  int wcyc = 0, rcyc = 0;
  always @(posedge wclk) wcyc <= wcyc + 1;
  always @(posedge rclk) rcyc <= rcyc + 1;

  // xorshift32; one private stream per checker.
  int unsigned rng = 32'h2545F491 ^ 32'(DEPTH);
  function automatic int rnd(int n);
    rng = rng ^ (rng << 13);
    rng = rng ^ (rng >> 17);
    rng = rng ^ (rng << 5);
    return int'(rng % unsigned'(n));
  endfunction

  logic [WIDTH-1:0] model [$];
  string            cur;
  string            order [$];
  string            first_fail [string];

  function automatic void flag(int cyc, string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cyc, expected, got);
  endfunction

  // Traffic generators
  bit writing = 1'b0, reading = 1'b0;
  int wr_pct = 100, rd_pct = 100;
  int wr_limit = 0;  // the writer stops once this many words have been accepted
  int n_wr = 0, n_rd = 0;
  bit w_acc = 1'b0, r_acc = 1'b0;

  always @(negedge wclk) begin
    if (wrst_n) begin
      wr_en   = writing && (n_wr < wr_limit) && (rnd(100) < wr_pct);
      wr_data = WIDTH'(rnd(256));
      w_acc   = wr_en && (full === 1'b0);
    end else begin
      wr_en = 1'b0;
      w_acc = 1'b0;
    end
  end

  always @(posedge wclk) begin
    if (w_acc) begin
      if (model.size() >= DEPTH) flag(wcyc, $sformatf("occupancy:<%0d", DEPTH), $sformatf("occupancy:%0d", model.size()));
      else model.push_back(wr_data);
      n_wr++;
    end
  end

  always @(negedge rclk) begin
    if (rrst_n) begin
      rd_en = reading && (rnd(100) < rd_pct);
      r_acc = rd_en && (empty === 1'b0);
    end else begin
      rd_en = 1'b0;
      r_acc = 1'b0;
    end
  end

  always @(posedge rclk) begin
    logic [WIDTH-1:0] exp;
    bit               check;
    check = 1'b0;
    if (r_acc) begin
      if (model.size() == 0) flag(rcyc, "occupancy:>0", "occupancy:0");
      else begin
        exp   = model.pop_front();
        check = 1'b1;
      end
      n_rd++;
    end
    #1;
    if (check && rd_data !== exp) flag(rcyc, $sformatf("rd_data:0x%02h", exp), $sformatf("rd_data:0x%02h", rd_data));
  end

  // Reset both domains together, hold at least four cycles of the slower clock, release each on its own clock.
  task automatic reset_dut();
    writing = 1'b0;
    reading = 1'b0;
    @(negedge wclk);
    @(negedge rclk);
    fork
      begin @(negedge wclk) wrst_n = 1'b0; end
      begin @(negedge rclk) rrst_n = 1'b0; end
    join
    model.delete();
    n_wr = 0;
    n_rd = 0;
    #(8 * (whalf > rhalf ? whalf : rhalf));
    fork
      begin @(negedge wclk) wrst_n = 1'b1; end
      begin @(negedge rclk) rrst_n = 1'b1; end
    join
  endtask

  task automatic begin_test(string name);
    whalf = 5;
    rhalf = 7;
    reset_dut();
    cur = {TAG, "_", name};
    order.push_back(cur);
  endtask

  task automatic end_test();
    writing = 1'b0;
    reading = 1'b0;
    repeat (2) @(posedge rclk);
    #2;
  endtask

  // Write n more words (reader off), then stop the writer.
  task automatic send(int n);
    int target, i;
    target   = n_wr + n;
    wr_limit = target;
    wr_pct   = 100;
    writing  = 1'b1;
    i = 0;
    while (n_wr < target && i < 8 * n + 100) begin
      @(posedge wclk);
      i++;
    end
    if (n_wr < target) flag(wcyc, $sformatf("writes:%0d", target), $sformatf("writes:%0d", n_wr));
    writing = 1'b0;
  endtask

  // Read n more words (writer off), then stop the reader.
  task automatic recv(int n);
    int target, i;
    target  = n_rd + n;
    rd_pct  = 100;
    reading = 1'b1;
    i = 0;
    while (n_rd < target && i < 8 * n + 100) begin
      @(posedge rclk);
      i++;
    end
    if (n_rd < target) flag(rcyc, $sformatf("reads:%0d", target), $sformatf("reads:%0d", n_rd));
    reading = 1'b0;
  endtask

  // Read everything the model still holds.
  task automatic drain();
    recv(model.size());
    repeat (2) @(posedge rclk);
    #2;
  endtask

  // Writer and reader run together until n words have been written and read.
  task automatic stream(int n, int wp, int rp);
    int wt, rt, i;
    wt = n_wr + n;
    rt = n_rd + n;
    wr_limit = wt;
    wr_pct   = wp;
    rd_pct   = rp;
    writing  = 1'b1;
    reading  = 1'b1;
    i = 0;
    while (n_rd < rt && i < 40 * n + 400) begin
      @(posedge wclk or posedge rclk);
      i++;
    end
    if (n_wr < wt) flag(wcyc, $sformatf("writes:%0d", wt), $sformatf("writes:%0d", n_wr));
    if (n_rd < rt) flag(rcyc, $sformatf("reads:%0d", rt), $sformatf("reads:%0d", n_rd));
    writing = 1'b0;
    reading = 1'b0;
  endtask

  task automatic expect_full(bit v);
    @(negedge wclk);
    if (full !== v) flag(wcyc, $sformatf("full:%b", v), $sformatf("full:%b", full));
  endtask

  task automatic expect_empty(bit v);
    @(negedge rclk);
    if (empty !== v) flag(rcyc, $sformatf("empty:%b", v), $sformatf("empty:%b", empty));
  endtask

  // Wait up to n rclk cycles for empty to go low.
  task automatic wait_not_empty(int n);
    int i;
    i = 0;
    @(negedge rclk);
    while (empty !== 1'b0 && i < n) begin
      @(negedge rclk);
      i++;
    end
    if (empty !== 1'b0) flag(rcyc, "empty:0", $sformatf("empty:%b", empty));
  endtask

  initial begin
    finished = 1'b0;

    // ---- reset ----
    begin_test("reset_state");
    repeat (8) expect_full(1'b0);
    repeat (8) expect_empty(1'b1);
    end_test();

    begin_test("reset_after_use");
    send(DEPTH);
    recv(DEPTH / 2);
    reset_dut();
    expect_full(1'b0);
    expect_empty(1'b1);
    repeat (8) expect_empty(1'b1);
    send(DEPTH);
    wait_not_empty(30);
    drain();
    end_test();

    // ---- basic ----
    begin_test("fill_to_full");
    send(DEPTH);
    expect_full(1'b1);
    repeat (6) expect_full(1'b1);
    wait_not_empty(30);
    drain();
    end_test();

    begin_test("drain_to_empty");
    send(DEPTH);
    drain();
    if (n_rd != DEPTH) flag(rcyc, $sformatf("reads:%0d", DEPTH), $sformatf("reads:%0d", n_rd));
    repeat (20) @(posedge rclk);
    expect_empty(1'b1);
    repeat (20) @(posedge wclk);
    expect_full(1'b0);
    send(DEPTH);
    drain();
    end_test();

    // ---- boundary ----
    begin_test("pointer_wrap");
    for (int i = 0; i < 12; i++) begin
      case (i % 4)
        0: send(DEPTH);
        1: send(DEPTH / 2 + 1);
        2: send(DEPTH - 1);
        default: send(1);
      endcase
      drain();
    end
    stream(3 * DEPTH + 1, 70, 70);
    drain();
    end_test();

    // ---- illegal ----
    begin_test("write_while_full_ignored");
    send(DEPTH);
    wr_limit = 1 << 30;
    wr_pct   = 100;
    writing  = 1'b1;
    repeat (DEPTH + 10) @(posedge wclk);
    writing = 1'b0;
    repeat (2) @(posedge wclk);
    if (n_wr != DEPTH) flag(wcyc, $sformatf("writes:%0d", DEPTH), $sformatf("writes:%0d", n_wr));
    expect_full(1'b1);
    wait_not_empty(30);
    drain();
    repeat (20) @(posedge wclk);
    send(2);
    drain();
    end_test();

    begin_test("read_while_empty_ignored");
    reading = 1'b1;
    rd_pct  = 100;
    repeat (20) @(posedge rclk);
    expect_empty(1'b1);
    send(3);
    wait_not_empty(30);
    repeat (20) @(posedge rclk);
    reading = 1'b0;
    if (n_rd != 3) flag(rcyc, "reads:3", $sformatf("reads:%0d", n_rd));
    reading = 1'b1;
    repeat (20) @(posedge rclk);
    reading = 1'b0;
    send(DEPTH);
    wait_not_empty(30);
    drain();
    end_test();

    // ---- flow-control ----
    begin_test("stream_fast_writer");
    whalf = 3;
    rhalf = 7;
    stream(8 * DEPTH, 100, 100);
    drain();
    end_test();

    begin_test("stream_fast_reader");
    whalf = 7;
    rhalf = 3;
    stream(8 * DEPTH, 100, 100);
    drain();
    end_test();

    // ---- random ----
    begin_test("random_traffic");
    wr_limit = 1 << 30;
    for (int ph = 0; ph < 6; ph++) begin
      case (ph)
        0: begin whalf = 5; rhalf = 7; wr_pct = 90; rd_pct = 30; end
        1: begin whalf = 3; rhalf = 7; wr_pct = 30; rd_pct = 90; end
        2: begin whalf = 7; rhalf = 3; wr_pct = 60; rd_pct = 60; end
        3: begin whalf = 5; rhalf = 5; wr_pct = 95; rd_pct = 95; end
        4: begin whalf = 4; rhalf = 9; wr_pct = 10; rd_pct = 10; end
        default: begin whalf = 9; rhalf = 4; wr_pct = 70; rd_pct = 50; end
      endcase
      writing = 1'b1;
      reading = 1'b1;
      repeat (400) @(posedge wclk);
    end
    writing = 1'b0;
    repeat (3) @(posedge wclk);  // a write driven before the stop may still be accepted
    if (n_wr < 100) flag(wcyc, "writes:>=100", $sformatf("writes:%0d", n_wr));
    if (n_rd < 100) flag(rcyc, "reads:>=100", $sformatf("reads:%0d", n_rd));
    drain();
    expect_empty(1'b1);
    end_test();

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic f16, f4, f2;

  tb_async_fifo_checker #(.DEPTH(16), .TAG("d16")) c16 (.finished(f16));
  tb_async_fifo_checker #(.DEPTH(4),  .TAG("d4"))  c4  (.finished(f4));
  tb_async_fifo_checker #(.DEPTH(2),  .TAG("d2"))  c2  (.finished(f2));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f16 === 1'b1 && f4 === 1'b1 && f2 === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
