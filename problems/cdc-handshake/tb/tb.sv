// Hidden testbench for cdc_handshake. Three clock pairs run side by side: destination slower,
// destination faster, and similar speeds. Source edges always fall on even times and destination
// edges on odd times, so the two clocks never switch together.
// Source inputs change on falling edges of src_clk. A source monitor samples at each rising edge
// (as the DUT does) and records every accepted word. A destination monitor checks just after each
// rising edge of dst_clk that every dst_valid pulse delivers the oldest accepted word, exactly
// once. Source-side failures report src_clk cycles; destination-side failures report dst_clk cycles.
module tb_cdc_checker #(
  parameter int    SH   = 4,   // src_clk half period (even)
  parameter int    DH   = 10,  // dst_clk half period (even)
  parameter int    DOFF = 3,   // first dst_clk rising edge (odd)
  parameter string TAG  = "a"
) (
  output logic finished
);
  logic       src_clk = 1'b0;
  logic       dst_clk = 1'b0;
  logic       src_rst_n = 1'b0;
  logic       dst_rst_n = 1'b0;
  logic       src_valid = 1'b0;
  logic [7:0] src_data = '0;
  logic       src_ready;
  logic       dst_valid;
  logic [7:0] dst_data;
  int         scycle = 0;
  int         dcycle = 0;

  cdc_handshake #(.WIDTH(8)) dut (
    .src_clk(src_clk), .src_rst_n(src_rst_n), .src_valid(src_valid), .src_data(src_data),
    .src_ready(src_ready), .dst_clk(dst_clk), .dst_rst_n(dst_rst_n), .dst_valid(dst_valid),
    .dst_data(dst_data)
  );

  always #SH src_clk = ~src_clk;
  initial begin
    #DOFF;
    dst_clk = 1'b1;
    forever #DH dst_clk = ~dst_clk;
  end
  always @(posedge src_clk) scycle <= scycle + 1;
  always @(posedge dst_clk) dcycle <= dcycle + 1;

  bit         active = 1'b0;  // both resets released
  logic [7:0] expq [$];       // accepted words not yet delivered
  int         accepted = 0;
  string      cur;
  string      order [$];
  string      first_fail [string];

  function automatic void flag(int cyc, string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cyc, expected, got);
  endfunction

  // Source monitor: values as the DUT samples them at the rising edge.
  always @(posedge src_clk) begin
    if (active && src_rst_n) begin
      if (src_ready === 1'b1 && expq.size() != 0)
        flag(scycle, "src_ready:0_until_the_word_is_delivered", "src_ready:1");
      if (src_valid === 1'b1 && src_ready === 1'b1) begin
        expq.push_back(src_data);
        accepted++;
      end
    end
  end

  // Destination monitor: the cycle's outputs, just after the rising edge.
  always @(posedge dst_clk) begin
    logic [7:0] e;
    #1;
    if (active && dst_rst_n) begin
      if (dst_valid === 1'b1) begin
        if (expq.size() == 0) begin
          flag(dcycle, "dst_valid:0_with_no_word_in_flight", $sformatf("dst_valid:1_dst_data:%02h", dst_data));
        end else begin
          e = expq.pop_front();
          if (dst_data !== e) flag(dcycle, $sformatf("dst_data:%02h", e), $sformatf("dst_data:%02h", dst_data));
        end
      end else if (dst_valid !== 1'b0) begin
        flag(dcycle, "dst_valid:0", $sformatf("dst_valid:%b", dst_valid));
      end
    end
  end

  task automatic begin_test(string name);
    int n;
    active    = 1'b0;
    src_valid = 1'b0;
    src_data  = 8'($urandom);
    src_rst_n = 1'b0;
    dst_rst_n = 1'b0;
    expq.delete();
    repeat (3) @(posedge src_clk);
    repeat (3) @(posedge dst_clk);
    cur = {TAG, "_", name};
    order.push_back(cur);
    fork
      begin @(posedge src_clk); #1 src_rst_n = 1'b1; end
      begin @(posedge dst_clk); #1 dst_rst_n = 1'b1; end
    join
    active = 1'b1;
    n = 0;
    while (src_ready !== 1'b1 && n < 10) begin
      @(posedge src_clk);
      #1;
      n++;
    end
    if (src_ready !== 1'b1) flag(scycle, "src_ready:1_within_10_cycles_of_reset", $sformatf("src_ready:%b", src_ready));
  endtask

  // Offer one word and hold it until an edge accepts it.
  task automatic send(logic [7:0] w);
    int seen, waited;
    @(negedge src_clk);
    src_valid = 1'b1;
    src_data  = w;
    waited    = 0;
    forever begin
      seen = accepted;
      @(posedge src_clk);
      #1;
      if (accepted != seen) break;
      waited++;
      if (waited > 200) begin
        flag(scycle, "src_ready:1_within_200_cycles", "src_ready:0");
        break;
      end
    end
  endtask

  // n source cycles with no valid word and garbage on src_data.
  task automatic idle(int n);
    repeat (n) begin
      @(negedge src_clk);
      src_valid = 1'b0;
      src_data  = 8'($urandom);
    end
  endtask

  // Wait until every accepted word has arrived, then stay quiet a while: nothing more may arrive.
  task automatic drain();
    int waited;
    waited = 0;
    while (expq.size() != 0 && waited < 400) begin
      idle(1);
      waited++;
    end
    if (expq.size() != 0) flag(scycle, "every_accepted_word_delivered", $sformatf("%0d_words_missing", expq.size()));
    idle(40);
    repeat (20) @(posedge dst_clk);
  endtask

  initial begin
    finished = 1'b0;

    begin_test("reset_idle");
    drain();

    begin_test("single_word");
    send(8'hA5);
    drain();

    begin_test("back_to_back");
    for (int i = 0; i < 40; i++) send(8'(i * 37 + 11));
    drain();

    begin_test("data_changes_after_accept");
    for (int i = 0; i < 20; i++) begin
      send(8'($urandom));
      idle(1 + $urandom_range(3));
    end
    drain();

    begin_test("long_gaps");
    for (int i = 0; i < 8; i++) begin
      send(8'($urandom));
      idle(30);
    end
    drain();

    begin_test("random_traffic");
    for (int i = 0; i < 200; i++) begin
      send(8'($urandom));
      if ($urandom_range(1) == 0) idle($urandom_range(4));
    end
    drain();

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic f_slow, f_fast, f_similar;

  tb_cdc_checker #(.SH(4),  .DH(10), .DOFF(3), .TAG("dst_slow"))    c_slow    (.finished(f_slow));
  tb_cdc_checker #(.SH(12), .DH(4),  .DOFF(1), .TAG("dst_fast"))    c_fast    (.finished(f_fast));
  tb_cdc_checker #(.SH(10), .DH(12), .DOFF(5), .TAG("similar"))     c_similar (.finished(f_similar));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f_slow && f_fast && f_similar);
    $display("DONE");
    $finish;
  end
endmodule
