// Hidden testbench for rr_arbiter_fair (round-robin over the requesters not yet served this round).
// Every test runs on N=4 and N=5. req is driven on the falling edge; grant is checked against a
// model just after req changes, and the model's priority and served bits advance at the rising edge.
module tb_rr_arbiter_fair_checker #(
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

  rr_arbiter_fair #(.N(N)) dut (.clk(clk), .rst_n(rst_n), .req(req), .grant(grant));

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  // Model: prio is the index with the highest priority, served the requesters granted this round.
  int           prio;
  logic [N-1:0] served;
  string        cur;
  string        order [$];
  string        first_fail [string];

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  function automatic logic [N-1:0] first_from_prio(logic [N-1:0] pool);
    for (int k = 0; k < N; k++)
      if (pool[(prio + k) % N]) return N'(1) << ((prio + k) % N);
    return '0;
  endfunction

  function automatic logic [N-1:0] expected_grant(logic [N-1:0] r);
    logic [N-1:0] pending;
    pending = r & ~served;
    return first_from_prio(pending != '0 ? pending : r);
  endfunction

  task automatic begin_test(string name);
    rst_n  = 1'b0;
    req    = '0;
    prio   = 0;
    served = '0;
    repeat (2) @(posedge clk);
    @(negedge clk) rst_n = 1'b1;
    cur = {TAG, "_", name};
    order.push_back(cur);
  endtask

  // One clock cycle with the given requests.
  task automatic step(logic [N-1:0] r);
    logic [N-1:0] exp;
    logic [N-1:0] pending;
    @(negedge clk);
    req = r;
    #1;
    exp     = expected_grant(r);
    pending = r & ~served;
    if (grant !== exp) flag($sformatf("grant:0x%0h", exp), $sformatf("grant:0x%0h", grant));
    @(posedge clk);
    if (exp != '0) begin
      served = (pending != '0) ? (served | exp) : exp;
      for (int i = 0; i < N; i++) if (exp[i]) prio = (i + 1) % N;
    end
  endtask

  initial begin
    finished = 1'b0;

    begin_test("reset_priority");
    step('1);

    begin_test("all_requesting_rotates");
    for (int i = 0; i < 3 * N; i++) step('1);

    begin_test("single_requester");
    for (int i = 0; i < 2 * N; i++) step(N'(1) << (N - 2));

    begin_test("no_request_keeps_state");
    step('1);
    step('1);
    for (int i = 0; i < 3; i++) step('0);
    for (int i = 0; i < 2 * N; i++) step('1);

    // Requesters 1..N-2 are served one at a time, then 0; requester N-1 was idle while the
    // priority passed it. When it asks, it must win over 1..N-2, which were served this round.
    begin_test("skipped_requester_goes_first");
    for (int i = 1; i <= N - 2; i++) step(N'(1) << i);
    step(~(N'(1) << (N - 1)));
    step(~N'(1));
    for (int i = 0; i < 2 * N; i++) step(~N'(1));

    // Two requesters alternate; the round ends whenever both were served, and the new round
    // starts with only its first winner served.
    begin_test("round_ends_when_waiting_served");
    for (int i = 0; i < 2 * N; i++) step(N'(1) | (N'(1) << (N - 1)));
    step(N'(1) << 1);
    step(N'(1) | (N'(1) << 1));
    step(N'(1) | (N'(1) << 1) | (N'(1) << (N - 1)));
    step(N'(1) | (N'(1) << 1) | (N'(1) << (N - 1)));

    begin_test("served_bit_outlives_request");
    step(N'(1) << 2);              // 2 is served and then stops asking
    step(N'(1));
    step((N'(1) << 2) | (N'(1) << 3) | N'(1));
    step((N'(1) << 2) | (N'(1) << 3) | N'(1));
    step((N'(1) << 2) | (N'(1) << 3) | N'(1));

    // Several requesters are unserved: the round-robin order from the priority decides, not the index.
    begin_test("unserved_in_priority_order");
    step(N'(1) << 2);                                   // the priority moves to 3
    step(N'(1) | (N'(1) << 1) | (N'(1) << 3));          // 3 comes first from the priority, not 0

    // A new round starts with its winner already served.
    begin_test("new_round_keeps_its_winner");
    step(N'(1));
    step(N'(1));                                        // 0 again: a new round, with 0 served
    step(N'(1) | (N'(1) << (N - 1)));
    step(N'(1) | (N'(1) << 1));                         // 1 is the only unserved one asking

    // A requester that never asks must not keep a round open.
    begin_test("idle_requester_does_not_hold_round");
    step(N'(1));
    step(N'(1) << (N - 1));
    step(N'(1) << (N - 1));                             // a new round: only N-1 is served
    step(N'(1) | (N'(1) << 1));                         // 0 is unserved again and comes first

    begin_test("random_requests");
    for (int i = 0; i < 600; i++) step(N'($urandom));

    begin_test("random_sparse_requests");
    for (int i = 0; i < 600; i++) step(N'($urandom) & N'($urandom));

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic f4, f5;

  tb_rr_arbiter_fair_checker #(.N(4), .TAG("n4")) c4 (.finished(f4));
  tb_rr_arbiter_fair_checker #(.N(5), .TAG("n5")) c5 (.finished(f5));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f4 === 1'b1 && f5 === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
