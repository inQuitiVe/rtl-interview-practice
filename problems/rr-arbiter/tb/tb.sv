// Hidden testbench for rr_arbiter. Every test runs on N=4 and N=5.
// req is driven on the falling edge; grant is checked against a model just before the rising edge.
module tb_rr_arbiter_checker #(
  parameter int    N   = 4,
  parameter string TAG = "n4"
) (
  output logic finished
);
  logic         clk = 1'b0;
  logic         rst_n = 1'b0;
  logic [N-1:0] req = '0;
  logic [N-1:0] grant;
  int           cycle = 0;

  rr_arbiter #(.N(N)) dut (.clk(clk), .rst_n(rst_n), .req(req), .grant(grant));

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  int    prio;  // model: index with the highest priority
  string cur;
  string order [$];
  string first_fail [string];

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  function automatic logic [N-1:0] expected_grant(logic [N-1:0] r);
    for (int k = 0; k < N; k++)
      if (r[(prio + k) % N]) return N'(1) << ((prio + k) % N);
    return '0;
  endfunction

  task automatic begin_test(string name);
    rst_n = 1'b0;
    req   = '0;
    prio  = 0;
    repeat (2) @(posedge clk);
    @(negedge clk) rst_n = 1'b1;
    cur = {TAG, "_", name};
    order.push_back(cur);
  endtask

  // One clock cycle with the given requests.
  task automatic step(logic [N-1:0] r);
    logic [N-1:0] exp;
    @(negedge clk);
    req = r;
    #1;
    exp = expected_grant(r);
    if (grant !== exp) flag($sformatf("grant:0x%0h", exp), $sformatf("grant:0x%0h", grant));
    @(posedge clk);
    for (int i = 0; i < N; i++) if (exp[i]) prio = (i + 1) % N;
  endtask

  initial begin
    finished = 1'b0;

    begin_test("reset_priority");
    step('1);

    begin_test("all_requesting_rotates");
    for (int i = 0; i < 3 * N; i++) step('1);

    begin_test("single_requester");
    for (int i = 0; i < 2 * N; i++) step(N'(1) << (N - 2));

    begin_test("no_request_no_grant");
    step('1);
    step('1);
    for (int i = 0; i < 3; i++) step('0);
    for (int i = 0; i < N; i++) step('1);

    begin_test("skips_idle_requesters");
    for (int i = 0; i < 2 * N; i++) step(N'(1) | (N'(1) << (N - 1)));

    begin_test("wraps_around");
    for (int i = 0; i < N - 1; i++) step(N'(1) << i);  // move the priority to N-1
    step(N'(1) << 1);                                   // only requester 1 asks: the search must wrap
    step(N'(1) | (N'(1) << 1));

    begin_test("random_requests");
    for (int i = 0; i < 600; i++) step(N'($urandom));

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic f4, f5;

  tb_rr_arbiter_checker #(.N(4), .TAG("n4")) c4 (.finished(f4));
  tb_rr_arbiter_checker #(.N(5), .TAG("n5")) c5 (.finished(f5));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f4 === 1'b1 && f5 === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
