// Hidden testbench for sync_fifo. Every test runs on DEPTH=16 and DEPTH=4.
// Inputs are driven on the falling edge; status is checked against a queue model
// before each rising edge, and rd_data is checked just after the edge that accepted a read.
module tb_sync_fifo_checker #(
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

  sync_fifo #(.WIDTH(WIDTH), .DEPTH(DEPTH)) dut (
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

  // Distinct, non-zero data for i in 0..254.
  function automatic logic [WIDTH-1:0] pat(int i);
    return WIDTH'((i * 37 + 11) % 255 + 1);
  endfunction

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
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

  // One clock cycle with the given requests.
  task automatic step(bit we, logic [WIDTH-1:0] wd, bit re);
    bit               w_acc, r_acc;
    logic [WIDTH-1:0] exp;
    @(negedge clk);
    wr_en   = we;
    wr_data = wd;
    rd_en   = re;
    if (full !== (model.size() == DEPTH)) flag($sformatf("full:%0d", model.size() == DEPTH), $sformatf("full:%b", full));
    if (empty !== (model.size() == 0)) flag($sformatf("empty:%0d", model.size() == 0), $sformatf("empty:%b", empty));
    w_acc = we && model.size() < DEPTH;  // acceptance is decided by the status before the edge
    r_acc = re && model.size() > 0;
    @(posedge clk);
    if (r_acc) exp = model.pop_front();
    if (w_acc) model.push_back(wd);
    #1;
    if (r_acc && rd_data !== exp) flag($sformatf("rd_data:0x%02h", exp), $sformatf("rd_data:0x%02h", rd_data));
  endtask

  task automatic write(logic [WIDTH-1:0] wd); step(1'b1, wd, 1'b0); endtask
  task automatic read(); step(1'b0, '0, 1'b1); endtask
  task automatic end_test(); step(1'b0, '0, 1'b0); endtask  // checks the status left by the last request

  initial begin
    finished = 1'b0;

    begin_test("reset_state");
    end_test();

    begin_test("fill_to_full");
    for (int i = 0; i < DEPTH; i++) write(pat(i));
    end_test();

    begin_test("drain_to_empty");
    for (int i = 0; i < DEPTH; i++) write(pat(i));
    for (int i = 0; i < DEPTH; i++) read();
    end_test();

    begin_test("write_while_full_ignored");
    for (int i = 0; i < DEPTH; i++) write(pat(i));
    write(pat(200));
    write(pat(201));
    for (int i = 0; i < DEPTH; i++) read();
    end_test();

    begin_test("read_while_empty_ignored");
    read();
    read();
    write(pat(3));
    read();
    end_test();

    begin_test("simultaneous_rw_at_full");
    for (int i = 0; i < DEPTH; i++) write(pat(i));
    step(1'b1, pat(100), 1'b1);  // read accepted, write ignored (full before the edge)
    for (int i = 0; i < DEPTH; i++) read();
    end_test();

    begin_test("simultaneous_rw_at_empty");
    step(1'b1, pat(5), 1'b1);  // write accepted, read ignored (empty before the edge)
    read();
    end_test();

    begin_test("simultaneous_rw_streaming");
    for (int i = 0; i < DEPTH / 2; i++) write(pat(i));
    for (int i = 0; i < 3 * DEPTH; i++) step(1'b1, pat(20 + i), 1'b1);
    for (int i = 0; i < DEPTH / 2; i++) read();
    end_test();

    begin_test("pointer_wrap");
    for (int i = 0; i < 3; i++) write(pat(i));
    for (int i = 0; i < 3; i++) read();
    for (int r = 0; r < 3; r++) begin
      for (int i = 0; i < DEPTH; i++) write(pat(10 + r * DEPTH + i));
      for (int i = 0; i < DEPTH; i++) read();
    end
    end_test();

    begin_test("random_scoreboard");
    for (int ph = 0; ph < 6; ph++) begin
      int wp, rp;
      case (ph)
        0: begin wp = 90; rp = 30; end
        1: begin wp = 30; rp = 90; end
        2: begin wp = 60; rp = 60; end
        3: begin wp = 95; rp = 95; end
        4: begin wp = 10; rp = 10; end
        default: begin wp = 70; rp = 50; end
      endcase
      for (int i = 0; i < 400; i++)
        step($urandom_range(99) < wp, WIDTH'($urandom), $urandom_range(99) < rp);
    end
    end_test();

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic f16, f4;

  tb_sync_fifo_checker #(.DEPTH(16), .TAG("d16")) c16 (.finished(f16));
  tb_sync_fifo_checker #(.DEPTH(4),  .TAG("d4"))  c4  (.finished(f4));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f16 === 1'b1 && f4 === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
