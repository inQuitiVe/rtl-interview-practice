// Hidden testbench for credit_rx. Every test runs on CREDITS = 4, 1 and 5 (WIDTH = 8).
// The tb closes the loop around the receiver. A model sender starts with CREDITS credits and sends a
// word only in a cycle in which it holds one; the word reaches in_valid/in_data after `fwd` extra
// link stages, and each credit_out pulse reaches the sender after `ret` extra stages. Inputs change
// on falling edges; every output is checked after they settle, before the next rising edge, against
// a queue model of the buffer: out_valid = the buffer holds a word, out_data = the oldest word,
// credit_out = a word left at the previous rising edge. A word that arrives while the model buffer
// is full is flagged as an overflow (it can only happen if a credit went back early). Each test ends
// by draining the loop and checking that one credit came back for every word that left, so the
// sender holds CREDITS credits again.
module tb_credit_rx_checker #(
  parameter int    CREDITS = 4,
  parameter string TAG     = "c4"
) (
  output logic finished
);
  localparam int WIDTH = 8;

  logic             clk = 1'b0;
  logic             rst_n = 1'b0;
  logic             in_valid = 1'b0;
  logic [WIDTH-1:0] in_data = '0;
  logic             out_valid;
  logic             out_ready = 1'b0;
  logic [WIDTH-1:0] out_data;
  logic             credit_out;
  int               cycle = 0;

  credit_rx #(.WIDTH(WIDTH), .CREDITS(CREDITS)) dut (
    .clk(clk), .rst_n(rst_n), .in_valid(in_valid), .in_data(in_data),
    .out_valid(out_valid), .out_ready(out_ready), .out_data(out_data), .credit_out(credit_out)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  // Link
  int               fwd, ret;   // extra register stages on the word path and on the credit path
  logic [WIDTH:0]   fline [$];  // word path, one {valid, data} entry per cycle
  bit               cline [$];  // credit path, one entry per cycle
  // Sender, downstream and buffer models
  int               scnt;       // credits the sender holds
  logic [WIDTH-1:0] q [$];      // words in the buffer, oldest first
  bit               prev_dep;   // a word left at the last rising edge
  int               n_out;      // words that left
  int               n_cred;     // credits that reached the sender

  string            cur;
  string            order [$];
  string            first_fail [string];

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  // Link delays may only change while nothing is on the link.
  function automatic void set_link(int f, int r);
    fwd = f;
    ret = r;
    fline.delete();
    cline.delete();
    repeat (f) fline.push_back('0);
    repeat (r) cline.push_back(1'b0);
  endfunction

  function automatic bit link_busy();
    foreach (fline[i]) if (fline[i][WIDTH]) return 1'b1;
    foreach (cline[i]) if (cline[i]) return 1'b1;
    return 1'b0;
  endfunction

  // One clock cycle. want: the sender sends a word if it holds a credit. rdy: downstream out_ready.
  task automatic cyc(bit want, bit rdy);
    bit             send, crd, dep;
    logic [WIDTH:0] w;
    @(negedge clk);
    send = want && scnt > 0;
    fline.push_back({send, WIDTH'($urandom)});
    w         = fline.pop_front();
    in_valid  = w[WIDTH];
    in_data   = w[WIDTH-1:0];
    out_ready = rdy;
    #1;
    if (out_valid !== (q.size() != 0))
      flag($sformatf("out_valid:%0d", q.size() != 0), $sformatf("out_valid:%b", out_valid));
    else if (q.size() != 0 && out_data !== q[0])
      flag($sformatf("out_data:0x%0h", q[0]), $sformatf("out_data:0x%0h", out_data));
    if (credit_out !== prev_dep)
      flag($sformatf("credit_out:%0d", prev_dep), $sformatf("credit_out:%b", credit_out));
    cline.push_back(credit_out === 1'b1);
    crd = cline.pop_front();
    @(posedge clk);
    dep = (q.size() != 0) && rdy;
    if (in_valid && q.size() >= CREDITS)
      flag($sformatf("buffer:at_most_%0d_words", CREDITS), $sformatf("buffer:overflow_word_%0d", q.size() + 1));
    if (dep) begin
      void'(q.pop_front());
      n_out++;
    end
    if (in_valid) q.push_back(in_data);
    if (crd) n_cred++;
    scnt     = scnt - int'(send) + int'(crd);
    prev_dep = dep;
  endtask

  task automatic cyc_rand(int send_pct, int ready_pct);
    cyc($urandom_range(99) < send_pct, $urandom_range(99) < ready_pct);
  endtask

  task automatic begin_test(string name, int f, int r);
    rst_n     = 1'b0;
    in_valid  = 1'b0;
    out_ready = 1'b0;
    set_link(f, r);
    scnt      = CREDITS;
    q.delete();
    prev_dep  = 1'b0;
    n_out     = 0;
    n_cred    = 0;
    repeat (2) @(posedge clk);
    cur = {TAG, "_", name};
    order.push_back(cur);
    #1;
    if (out_valid !== 1'b0 || credit_out !== 1'b0)
      flag("out_valid:0_credit_out:0_after_reset", $sformatf("out_valid:%b_credit_out:%b", out_valid, credit_out));
    @(negedge clk) rst_n = 1'b1;
  endtask

  // Stop sending, let every word leave and every credit reach the sender, then compare the counts.
  task automatic quiesce();
    int n;
    n = 0;
    while (n < 200 && (q.size() != 0 || prev_dep || link_busy())) begin
      cyc(1'b0, 1'b1);
      n++;
    end
    repeat (3) cyc(1'b0, 1'b1);
    if (q.size() != 0) flag("buffer_drained", $sformatf("%0d_words_still_buffered", q.size()));
    if (n_cred != n_out) flag($sformatf("credits_returned:%0d", n_out), $sformatf("credits_returned:%0d", n_cred));
    else if (scnt != CREDITS) flag($sformatf("sender_credits:%0d", CREDITS), $sformatf("sender_credits:%0d", scnt));
  endtask

  initial begin
    finished = 1'b0;

    // Idle after reset: no word offered and no credit, whatever out_ready does; then one word.
    begin_test("reset_empty", 0, 0);
    for (int i = 0; i < 6; i++) cyc(1'b0, 1'(i % 2));
    cyc(1'b1, 1'b1);
    quiesce();

    // Single words with gaps: each is offered from the cycle after it arrives and leaves at the next
    // edge; its credit follows one cycle later. Then the same with a stalled cycle in between.
    begin_test("single_word_latency", 0, 0);
    for (int i = 0; i < 4; i++) begin
      cyc(1'b1, 1'b1);
      repeat (4) cyc(1'b0, 1'b1);
    end
    for (int i = 0; i < 3; i++) begin
      cyc(1'b1, 1'b0);
      cyc(1'b0, 1'b0);
      cyc(1'b0, 1'b1);
      repeat (4) cyc(1'b0, 1'b1);
    end
    quiesce();

    // Downstream stalls: the sender fills the buffer and runs out of credits; the oldest word stays
    // on the output and no credit goes back. Then everything leaves, one credit per cycle.
    begin_test("fill_and_stall", 0, 0);
    repeat (CREDITS + 8) cyc(1'b1, 1'b0);
    repeat (CREDITS + 4) cyc(1'b0, 1'b1);
    repeat (CREDITS + 4) cyc(1'b1, 1'b0);
    repeat (2 * CREDITS + 8) cyc(1'b1, 1'b1);
    quiesce();

    // Streaming: words arrive and leave at the same edges, so the occupancy stays the same while
    // credits keep flowing back. Then downstream accepts only every other cycle.
    begin_test("arrive_and_leave_same_edge", 0, 0);
    repeat (60) cyc(1'b1, 1'b1);
    for (int i = 0; i < 40; i++) cyc(1'b1, 1'(i % 2));
    quiesce();

    // Stalls of every length from 0 to CREDITS between short bursts of flow, so both pointers wrap
    // many times, starting from every entry.
    begin_test("pointer_wrap", 1, 1);
    for (int r = 0; r < 4 * CREDITS + 6; r++) begin
      repeat (r % (CREDITS + 2)) cyc(1'b1, 1'b0);
      repeat (r % 3 + 1) cyc(1'b1, 1'b1);
    end
    quiesce();

    // A long link (3 extra stages out, 4 back): the loop runs on credits that are on their way.
    begin_test("long_link_round_trip", 3, 4);
    repeat (150) cyc(1'b1, 1'b1);
    repeat (150) cyc_rand(100, 50);
    quiesce();

    // Random sends, downstream stalls and link delays, in phases that each end with a drain.
    begin_test("random_closed_loop", 0, 0);
    for (int ph = 0; ph < 8; ph++) begin
      int send_pct, ready_pct;
      set_link($urandom_range(3), $urandom_range(3));
      send_pct  = (ph % 2 == 0) ? 100 : 20 + $urandom_range(80);
      ready_pct = 10 + $urandom_range(90);
      for (int i = 0; i < 250; i++) cyc_rand(send_pct, ready_pct);
      quiesce();
    end

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic f4, f1, f5;

  tb_credit_rx_checker #(.CREDITS(4), .TAG("c4")) c4 (.finished(f4));
  tb_credit_rx_checker #(.CREDITS(1), .TAG("c1")) c1 (.finished(f1));
  tb_credit_rx_checker #(.CREDITS(5), .TAG("c5")) c5 (.finished(f5));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f4 === 1'b1 && f1 === 1'b1 && f5 === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
