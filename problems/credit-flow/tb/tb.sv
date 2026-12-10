// Hidden testbench for credit_tx. Every test runs on (WIDTH, CREDITS) = (8, 4), (16, 1) and (8, 5).
// The tb closes the loop around the sender. Inputs change on falling edges; every output is checked
// after they settle, before the next rising edge. A link model passes each word the sender puts out
// through `fwd` extra register stages to a receiver model with a buffer of exactly CREDITS words,
// which flags an overflow if a word arrives while the buffer is full. A word that arrives at a
// rising edge can be freed at the next one at the earliest; each freed entry returns one credit
// (credit_in = 1 for one cycle) in the cycle after the edge that frees it, plus `ret` extra stages.
// A credit model counts the credits the sender holds. Every cycle, in_ready is checked against it
// (1 when the sender holds a credit; 0 when it holds none and no credit arrives; either value when a
// credit arrives at a count of 0), and out_valid/out_data against the word accepted at the previous
// rising edge. Each test ends by draining the loop and checking that the sender takes exactly
// CREDITS more words while no credit comes back.
module tb_credit_tx_checker #(
  parameter int    WIDTH   = 8,
  parameter int    CREDITS = 4,
  parameter string TAG     = "c4"
) (
  output logic finished
);
  logic             clk = 1'b0;
  logic             rst_n = 1'b0;
  logic             in_valid = 1'b0;
  logic             in_ready;
  logic [WIDTH-1:0] in_data = '0;
  logic             out_valid;
  logic [WIDTH-1:0] out_data;
  logic             credit_in = 1'b0;
  int               cycle = 0;

  credit_tx #(.WIDTH(WIDTH), .CREDITS(CREDITS)) dut (
    .clk(clk), .rst_n(rst_n), .in_valid(in_valid), .in_ready(in_ready), .in_data(in_data),
    .out_valid(out_valid), .out_data(out_data), .credit_in(credit_in)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  // Link and receiver model
  int               fwd, ret;   // extra register stages on the word path and on the credit path
  bit               fline [$];  // word path, one entry per cycle (1: a word)
  bit               cline [$];  // credit path, one entry per cycle (1: a credit)
  int               rx_occ;     // words in the receiver's buffer
  int               rx_budget;  // entries the receiver may still free (-1: no limit, 0: holds them)
  int               drain_pct;  // chance in % that the receiver frees an entry in a cycle
  // Sender model
  int               credits;    // credits the sender holds in the current cycle
  bit               exp_ov;     // a word was accepted at the last rising edge
  logic [WIDTH-1:0] exp_od;     // that word
  bit               up_valid;   // upstream offers a word
  bit               up_taken;   // the last rising edge took it
  int               n_acc;      // words accepted since the counter was last cleared
  bit               full_rate;  // expect a word accepted in every cycle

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
    repeat (f) fline.push_back(1'b0);
    repeat (r + 1) cline.push_back(1'b0);
  endfunction

  function automatic bit link_busy();
    foreach (fline[i]) if (fline[i]) return 1'b1;
    foreach (cline[i]) if (cline[i]) return 1'b1;
    return 1'b0;
  endfunction

  // One clock cycle. want: upstream offers a new word if it has none waiting to be taken.
  task automatic cyc(bit want);
    bit acc, crd, arr, freed;
    int occ;
    @(negedge clk);
    crd = cline.pop_front();
    if (!(up_valid && !up_taken)) begin
      up_valid = want;
      in_data  = WIDTH'($urandom);
    end
    in_valid  = up_valid;
    credit_in = crd;
    #1;
    if (in_ready !== 1'b0 && in_ready !== 1'b1)
      flag("in_ready:0_or_1", $sformatf("in_ready:%b", in_ready));
    else if (credits > 0 && in_ready !== 1'b1)
      flag($sformatf("in_ready:1_holding_%0d_credits", credits), "in_ready:0");
    else if (credits == 0 && !crd && in_ready !== 1'b0)
      flag("in_ready:0_holding_no_credit", "in_ready:1");
    if (out_valid !== exp_ov)
      flag($sformatf("out_valid:%0d", exp_ov), $sformatf("out_valid:%b", out_valid));
    else if (exp_ov && out_data !== exp_od)
      flag($sformatf("out_data:0x%0h", exp_od), $sformatf("out_data:0x%0h", out_data));
    acc = (in_valid && in_ready === 1'b1);
    if (full_rate && !acc) flag("a_word_accepted_every_cycle", $sformatf("in_valid:%b_in_ready:%b", in_valid, in_ready));
    // The word on the sender's output enters the link; one may reach the receiver at this edge.
    fline.push_back(out_valid === 1'b1);
    arr = fline.pop_front();
    // The receiver frees its oldest entry, then stores the arriving word.
    occ   = rx_occ;
    freed = (occ > 0 && rx_budget != 0 && $urandom_range(99) < drain_pct);
    if (freed && rx_budget > 0) rx_budget--;
    if (arr && occ >= CREDITS)
      flag($sformatf("receiver_buffer:at_most_%0d_words", CREDITS), $sformatf("receiver_buffer:overflow_word_%0d", occ + 1));
    rx_occ = occ - int'(freed) + int'(arr);
    cline.push_back(freed);
    @(posedge clk);
    credits  = credits - int'(acc) + int'(crd);
    exp_ov   = acc;
    exp_od   = in_data;
    up_taken = acc;
    if (acc) n_acc++;
  endtask

  task automatic begin_test(string name, int f, int r);
    rst_n     = 1'b0;
    in_valid  = 1'b0;
    credit_in = 1'b0;
    set_link(f, r);
    rx_occ    = 0;
    rx_budget = -1;
    drain_pct = 100;
    credits   = CREDITS;
    exp_ov    = 1'b0;
    up_valid  = 1'b0;
    up_taken  = 1'b0;
    n_acc     = 0;
    full_rate = 1'b0;
    repeat (2) @(posedge clk);
    cur = {TAG, "_", name};
    order.push_back(cur);
    #1;
    if (out_valid !== 1'b0) flag("out_valid:0_after_reset", $sformatf("out_valid:%b", out_valid));
    @(negedge clk) rst_n = 1'b1;
  endtask

  // Stop offering new words and let the receiver free everything; all credits come home.
  task automatic quiesce();
    int n;
    rx_budget = -1;
    drain_pct = 100;
    n = 0;
    while (n < 200 && ((up_valid && !up_taken) || exp_ov || rx_occ > 0 || link_busy())) begin
      cyc(1'b0);
      n++;
    end
    repeat (2) cyc(1'b0);
    if (rx_occ != 0 || link_busy()) flag("loop_drained", $sformatf("%0d_words_still_in_the_receiver", rx_occ));
    if (credits != CREDITS) flag($sformatf("credits_back:%0d", CREDITS), $sformatf("credits_back:%0d", credits));
  endtask

  // With the loop drained and the receiver holding every word, the sender takes exactly CREDITS words.
  task automatic count_check();
    rx_budget = 0;
    n_acc     = 0;
    repeat (CREDITS + 4) cyc(1'b1);
    if (n_acc != CREDITS)
      flag($sformatf("words_sent_with_no_credit_back:%0d", CREDITS), $sformatf("words_sent_with_no_credit_back:%0d", n_acc));
  endtask

  task automatic end_test();
    quiesce();
    count_check();
  endtask

  task automatic pattern(string s);
    for (int i = 0; i < s.len(); i++) cyc(s[i] == "1");
  endtask

  initial begin
    finished = 1'b0;

    // After reset: in_ready at once, exactly CREDITS words with no credit back, then in_ready = 0.
    begin_test("reset_full_credits", 0, 0);
    rx_budget = 0;
    cyc(1'b0);
    n_acc = 0;
    repeat (CREDITS + 4) cyc(1'b1);
    if (n_acc != CREDITS)
      flag($sformatf("words_sent_after_reset:%0d", CREDITS), $sformatf("words_sent_after_reset:%0d", n_acc));

    // Single words and short bursts with gaps: each word is on the output in the next cycle only.
    begin_test("out_one_cycle_later", 0, 0);
    pattern("1000100101100011101000001");
    end_test();

    // Out of credits with a word waiting; each single credit that returns lets exactly one word go.
    begin_test("credit_return_reenables", 0, 1);
    rx_budget = 0;
    repeat (CREDITS + 4) cyc(1'b1);
    for (int k = 0; k < 3; k++) begin
      rx_budget = 1;
      repeat (6) cyc(1'b1);
    end
    end_test();

    // Streaming on a short loop: a word goes and a credit returns at the same edges. Then the
    // receiver stops, and the sender must run dry after exactly the credits it still holds.
    begin_test("send_and_return_same_cycle", 0, 0);
    repeat (40) cyc(1'b1);
    rx_budget = 0;
    repeat (CREDITS + 8) cyc(1'b1);
    end_test();

    // Credits return in consecutive cycles, first with no traffic, then while words keep going.
    begin_test("credit_in_bursts", 0, 2);
    rx_budget = 0;
    repeat (CREDITS) cyc(1'b1);
    repeat (3) cyc(1'b0);
    rx_budget = -1;
    repeat (CREDITS + 6) cyc(1'b0);
    rx_budget = 0;
    repeat (CREDITS) cyc(1'b1);
    repeat (2) cyc(1'b0);
    rx_budget = -1;
    repeat (CREDITS + 8) cyc(1'b1);
    end_test();

    // The receiver frees an entry in only a quarter of the cycles while the sender always has data.
    begin_test("slow_receiver_never_overflows", 1, 1);
    drain_pct = 25;
    repeat (300) cyc(1'b1);
    end_test();

    // Round trip of this loop: 4 cycles, or 3 if a returning credit is used at once. With at least
    // 4 credits a word must be accepted every cycle. With fewer, only the per-cycle rules apply.
    begin_test("full_rate_with_enough_credits", 0, 0);
    full_rate = (CREDITS >= 4);
    repeat (200) cyc(1'b1);
    full_rate = 1'b0;
    end_test();

    // A long link (3 extra stages out, 4 back): throughput is limited by the round trip, but the
    // sender must still use every credit at once and never overflow the receiver.
    begin_test("long_link_latency", 3, 4);
    repeat (300) cyc(1'b1);
    end_test();

    // Random offered load, receiver speed and link delays, in phases that each end with a drain.
    begin_test("random_traffic", 0, 0);
    for (int ph = 0; ph < 8; ph++) begin
      int in_pct;
      set_link($urandom_range(3), $urandom_range(3));
      in_pct    = (ph % 2 == 0) ? 100 : 20 + $urandom_range(70);
      drain_pct = 10 + $urandom_range(90);
      for (int i = 0; i < 250; i++) cyc($urandom_range(99) < in_pct);
      quiesce();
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
  logic f4, f1, f5;

  tb_credit_tx_checker #(.WIDTH(8),  .CREDITS(4), .TAG("c4")) c4 (.finished(f4));
  tb_credit_tx_checker #(.WIDTH(16), .CREDITS(1), .TAG("c1")) c1 (.finished(f1));
  tb_credit_tx_checker #(.WIDTH(8),  .CREDITS(5), .TAG("c5")) c5 (.finished(f5));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f4 === 1'b1 && f1 === 1'b1 && f5 === 1'b1);
    $display("DONE");
    $finish;
  end
endmodule
