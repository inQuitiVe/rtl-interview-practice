// Hidden testbench for sync_fifo_fwft. Every test runs on DEPTH=16 and DEPTH=4.
// Inputs are driven on the falling edge. One time unit later, with the new inputs applied, full and
// empty are checked against a queue model of the stored entries, and while the model holds an entry
// rd_data must show the oldest one. So rd_data is checked in every cycle in which the FIFO is not
// empty, with or without a read, and no output may react to wr_en, wr_data or rd_en before the edge.
module tb_fwft_checker #(
  parameter int    DEPTH = 16,
  parameter string TAG   = "d16"
) (
  output logic finished
);
  localparam int WIDTH = 8;

  logic             clk = 1'b0;
  logic             rst_n = 1'b0;
  logic             wr_en = 1'b0;
  logic             rd_en = 1'b0;
  logic [WIDTH-1:0] wr_data = '0;
  logic             full, empty;
  logic [WIDTH-1:0] rd_data;
  int               cycle = 0;

  sync_fifo_fwft #(.WIDTH(WIDTH), .DEPTH(DEPTH)) dut (
    .clk(clk), .rst_n(rst_n),
    .wr_en(wr_en), .wr_data(wr_data), .full(full),
    .rd_en(rd_en), .rd_data(rd_data), .empty(empty)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  logic [WIDTH-1:0] model [$];
  string            cur;
  string            order [$];
  string            first_fail [string];
  bit               is_done = 1'b0;

  // Distinct, non-zero data for i in 0..254.
  function automatic logic [WIDTH-1:0] pat(int i);
    return WIDTH'((i * 37 + 11) % 255 + 1);
  endfunction

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  // Called by the top-level watchdog if this checker has not finished in time.
  function automatic void timed_out();
    flag("test_finished_in_time", "watchdog_timeout");
  endfunction

  task automatic reset_dut();
    rst_n = 1'b0;
    wr_en = 1'b0;
    rd_en = 1'b0;
    model.delete();
    repeat (2) @(posedge clk);
    @(negedge clk) rst_n = 1'b1;
  endtask

  task automatic begin_test(string name);
    reset_dut();
    cur = {TAG, "_", name};
    order.push_back(cur);
  endtask

  // One clock cycle with the given requests. The outputs are checked after the inputs settle.
  task automatic step(bit we, logic [WIDTH-1:0] wd, bit re);
    bit w_acc, r_acc;
    @(negedge clk);
    wr_en   = we;
    wr_data = wd;
    rd_en   = re;
    #1;
    if (empty !== (model.size() == 0)) flag($sformatf("empty:%0d", model.size() == 0), $sformatf("empty:%b", empty));
    if (full !== (model.size() == DEPTH)) flag($sformatf("full:%0d", model.size() == DEPTH), $sformatf("full:%b", full));
    if (model.size() > 0 && rd_data !== model[0]) flag($sformatf("rd_data:0x%02h", model[0]), $sformatf("rd_data:0x%02h", rd_data));
    w_acc = we && model.size() < DEPTH;  // acceptance is decided by the contents before the edge
    r_acc = re && model.size() > 0;
    @(posedge clk);
    if (r_acc) void'(model.pop_front());
    if (w_acc) model.push_back(wd);
  endtask

  task automatic write(logic [WIDTH-1:0] wd); step(1'b1, wd, 1'b0); endtask
  task automatic read(); step(1'b0, '0, 1'b1); endtask
  task automatic idle(int n = 1); repeat (n) step(1'b0, '0, 1'b0); endtask
  task automatic end_test(); idle(1); endtask  // checks the outputs left by the last request

  initial begin
    finished = 1'b0;

    // The head shows without any read and stays while younger words are written behind it.
    begin_test("fwft_head_visible");
    write(pat(0));
    idle(3);
    write(pat(1));
    write(pat(2));
    idle(3);
    read();
    idle(2);
    for (int i = 3; i < DEPTH + 1; i++) write(pat(i));
    idle(2);
    end_test();

    // After each read the next entry shows in the very next cycle, for reads back to back and with gaps.
    begin_test("pop_shows_next");
    for (int i = 0; i < DEPTH; i++) write(pat(10 + i));
    for (int i = 0; i < DEPTH; i++) read();
    for (int i = 0; i < DEPTH; i++) write(pat(40 + i));
    for (int i = 0; i < DEPTH; i++) begin
      read();
      idle(1);
    end
    end_test();

    // A word written into an empty FIFO is not visible during its own write cycle (empty stays 1) and
    // shows, with empty = 0, in the cycle right after the edge. Also right after a read that emptied it.
    begin_test("write_into_empty_next_cycle");
    for (int i = 0; i < 4; i++) begin
      write(pat(70 + i));
      read();
    end
    write(pat(80));
    idle(1);
    read();
    write(pat(81));
    write(pat(82));
    read();
    read();
    write(pat(83));
    end_test();

    // With one entry, a read and a write at the same edge: the new word is the head right after it.
    begin_test("simultaneous_read_write_when_one_entry");
    write(pat(100));
    for (int i = 0; i < 6; i++) step(1'b1, pat(101 + i), 1'b1);
    idle(1);
    step(1'b1, pat(110), 1'b1);
    read();
    write(pat(111));
    write(pat(112));
    for (int i = 0; i < 4; i++) step(1'b1, pat(113 + i), 1'b1);  // two entries
    read();
    step(1'b1, pat(120), 1'b1);  // one entry again
    end_test();

    // full and empty follow the contents exactly; ignored requests change nothing.
    begin_test("full_and_empty_flags");
    for (int i = 0; i < DEPTH; i++) write(pat(130 + i));
    write(pat(200));                // write while full: ignored
    write(pat(201));
    step(1'b1, pat(202), 1'b1);     // at full: read accepted, write ignored
    write(pat(203));                // one free entry again
    for (int i = 0; i < DEPTH; i++) read();
    read();                         // read while empty: ignored
    read();
    step(1'b1, pat(204), 1'b1);     // at empty: write accepted, read ignored
    read();
    end_test();

    begin_test("random_traffic");
    for (int ph = 0; ph < 6; ph++) begin
      int wp, rp;
      case (ph)
        0: begin wp = 90; rp = 30; end
        1: begin wp = 30; rp = 90; end
        2: begin wp = 60; rp = 60; end
        3: begin wp = 95; rp = 95; end
        4: begin wp = 20; rp = 20; end
        default: begin wp = 70; rp = 50; end
      endcase
      for (int i = 0; i < 400; i++)
        step($urandom_range(99) < wp, WIDTH'($urandom), $urandom_range(99) < rp);
    end
    end_test();

    is_done  = 1'b1;
    finished = 1'b1;
  end

  function automatic void report();
    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
  endfunction
endmodule

module tb;
  logic f16, f4;

  tb_fwft_checker #(.DEPTH(16), .TAG("d16")) c16 (.finished(f16));
  tb_fwft_checker #(.DEPTH(4),  .TAG("d4"))  c4  (.finished(f4));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    fork
      wait (f16 === 1'b1 && f4 === 1'b1);
      #1_000_000;  // watchdog: the tests take well under 100000 time units
    join_any
    if (!c16.is_done) c16.timed_out();
    if (!c4.is_done) c4.timed_out();
    c16.report();
    c4.report();
    $display("DONE");
    $finish;
  end
endmodule
