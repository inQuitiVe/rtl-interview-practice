module tb;
  logic clk = 0;
  logic rst_n = 0;
  logic start = 0;
  logic done;
  logic [3:0] count;
  int cycle = 0;

  dummy dut (.clk(clk), .rst_n(rst_n), .start(start), .done(done), .count(count));

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    repeat (2) @(posedge clk);
    @(negedge clk) rst_n = 1;
    @(negedge clk) start = 1;
    @(negedge clk) start = 0;
    wait (done === 1'b1);
    #1;
    if (count == 4'd5) $display("TEST count_at_done PASS");
    else $display("TEST count_at_done FAIL cycle=%0d expected=0x5 got=0x%0h", cycle, count);
    @(posedge clk);
    #1;
    if (done == 1'b0) $display("TEST done_is_pulse PASS");
    else $display("TEST done_is_pulse FAIL cycle=%0d expected=0x0 got=0x%0h", cycle, done);
    $display("DONE");
    $finish;
  end
endmodule
