// Hidden testbench for stream_arb2 (WIDTH=16). The outputs are combinational from the inputs, so
// inputs change on falling edges and every output is checked just before the next rising edge,
// which is when the DUT samples them. A model of the arbiter (the hold while a word is waiting, and
// which input completed the most recent transfer) gives the exact out_valid and out_data and the
// ready of every valid input; the ready of an input whose valid is 0 is never checked. Each sender
// follows the valid/ready rule against the DUT's own ready. A per-input scoreboard checks that every
// word taken from an input leaves on the output exactly once and in order; each word carries its
// sender's index in its top bit, so the scoreboard knows which input it came from.
module tb;
  localparam int W = 16;

  logic         clk = 1'b0;
  logic         rst_n = 1'b0;
  logic         in0_valid = 1'b0;
  logic         in0_ready;
  logic [W-1:0] in0_data = '0;
  logic         in1_valid = 1'b0;
  logic         in1_ready;
  logic [W-1:0] in1_data = '0;
  logic         out_valid;
  logic         out_ready = 1'b0;
  logic [W-1:0] out_data;
  int           cycle = 0;

  stream_arb2 #(.WIDTH(W)) dut (
    .clk(clk), .rst_n(rst_n),
    .in0_valid(in0_valid), .in0_ready(in0_ready), .in0_data(in0_data),
    .in1_valid(in1_valid), .in1_ready(in1_ready), .in1_data(in1_data),
    .out_valid(out_valid), .out_ready(out_ready), .out_data(out_data)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  // Senders: the word each one offers, and whether the last rising edge took it.
  bit           s_valid [2];
  logic [W-1:0] s_data  [2];
  bit           s_taken [2];
  // Model of the arbiter.
  int           last_xfer;  // input that completed the most recent transfer; -1 if none since reset
  bit           waiting;    // the last rising edge left a word waiting on the output
  int           wait_sel;   // the input whose word is waiting
  // Scoreboard: words taken from each input and not yet seen on the output.
  logic [W-1:0] sb [2][$];

  string        cur;
  string        order [$];
  string        first_fail [string];

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  function automatic logic ready_of(int i);
    return (i == 0) ? in0_ready : in1_ready;
  endfunction

  // The input the statement requires to be chosen in this cycle, or -1 when no input is valid.
  function automatic int model_sel();
    if (!s_valid[0] && !s_valid[1]) return -1;
    if (waiting && s_valid[wait_sel]) return wait_sel;                 // a waiting word keeps its input
    if (s_valid[0] && s_valid[1]) return (last_xfer == 0) ? 1 : 0;    // tie: not the last one served
    return s_valid[1] ? 1 : 0;                                         // only one input is valid
  endfunction

  // Sender i keeps a word that has not been taken yet; otherwise it offers a new word if want is set.
  function automatic void offer(int i, bit want);
    if (s_valid[i] && !s_taken[i]) return;
    s_valid[i] = want;
    s_data[i]  = W'($urandom);
    if (want) s_data[i][W-1] = (i == 1);  // tag: which input the word comes from
  endfunction

  // Compare every specified output with the model; sel is the model's choice (-1: no input valid).
  function automatic void check_outputs(int sel);
    string exp_s, got_s;
    bit    bad;
    if (sel < 0) begin
      if (out_valid !== 1'b0) flag("out_valid:0", $sformatf("out_valid:%b", out_valid));
      return;
    end
    exp_s = $sformatf("out_valid:1_out_data:0x%h", s_data[sel]);
    got_s = $sformatf("out_valid:%b_out_data:0x%h", out_valid, out_data);
    bad   = (out_valid !== 1'b1) || (out_data !== s_data[sel]);
    for (int i = 0; i < 2; i++) begin
      logic e;
      if (!s_valid[i]) continue;  // the ready of an input that is not valid is not specified
      e = (i == sel) ? out_ready : 1'b0;
      exp_s = {exp_s, $sformatf("_in%0d_ready:%b", i, e)};
      got_s = {got_s, $sformatf("_in%0d_ready:%b", i, ready_of(i))};
      if (ready_of(i) !== e) bad = 1'b1;
    end
    if (bad) flag(exp_s, got_s);
  endfunction

  // Record what the coming rising edge transfers, as the DUT presents it, and score the output.
  function automatic void record_transfers();
    s_taken[0] = (in0_valid === 1'b1 && in0_ready === 1'b1);
    s_taken[1] = (in1_valid === 1'b1 && in1_ready === 1'b1);
    if (s_taken[0]) sb[0].push_back(in0_data);
    if (s_taken[1]) sb[1].push_back(in1_data);
    if (out_valid === 1'b1 && out_ready === 1'b1) begin
      logic         src;
      logic [W-1:0] e;
      src = out_data[W-1];
      if (src !== 1'b0 && src !== 1'b1)
        flag("out_data:a_word_that_was_sent", $sformatf("out_data:0x%h", out_data));
      else if (sb[int'(src)].size() == 0)
        flag($sformatf("in%0d_ready:1_when_its_word_is_delivered", src),
             $sformatf("out_data:0x%h_delivered_without_being_taken", out_data));
      else begin
        e = sb[int'(src)].pop_front();
        if (out_data !== e)
          flag($sformatf("out_data:0x%h_the_next_word_taken_from_in%0d", e, src), $sformatf("out_data:0x%h", out_data));
      end
    end
  endfunction

  function automatic void check_all_delivered();
    for (int i = 0; i < 2; i++)
      if (sb[i].size() != 0)
        flag($sformatf("every_word_taken_from_in%0d_delivered", i), $sformatf("%0d_words_missing", sb[i].size()));
  endfunction

  // One clock cycle: sender i offers a new word if want_i (an untaken word is always kept), and the
  // receiver drives out_ready = rdy. Inputs change on the falling edge; outputs are checked just
  // before the rising edge, and the model then follows what that edge did.
  task automatic cyc(bit want0, bit want1, bit rdy);
    int sel;
    @(negedge clk);
    offer(0, want0);
    offer(1, want1);
    in0_valid = s_valid[0];
    in0_data  = s_data[0];
    in1_valid = s_valid[1];
    in1_data  = s_data[1];
    out_ready = rdy;
    #4;
    sel = model_sel();
    check_outputs(sel);
    record_transfers();
    @(posedge clk);
    if (sel < 0) begin
      waiting = 1'b0;
    end else if (rdy) begin
      last_xfer = sel;
      waiting   = 1'b0;
    end else begin
      waiting  = 1'b1;
      wait_sel = sel;
    end
  endtask

  // Reset, with both senders idle as the statement requires; any word still offered is dropped.
  // rst_n is released just after a rising edge, so the next cycle is the first one out of reset and
  // the next edge is the first one that can transfer a word.
  task automatic apply_reset();
    @(negedge clk);
    rst_n     = 1'b0;
    s_valid   = '{1'b0, 1'b0};
    s_taken   = '{1'b0, 1'b0};
    in0_valid = 1'b0;
    in1_valid = 1'b0;
    out_ready = 1'b0;
    repeat (2) @(posedge clk);
    #1;
    if (out_valid !== 1'b0) flag("out_valid:0_in_reset", $sformatf("out_valid:%b", out_valid));
    rst_n     = 1'b1;
    last_xfer = -1;
    waiting   = 1'b0;
    wait_sel  = 0;
  endtask

  task automatic begin_test(string name);
    cur = name;
    order.push_back(cur);
    sb[0].delete();
    sb[1].delete();
    apply_reset();
  endtask

  // Stop offering new words, let the receiver take everything still offered, and check that every
  // word taken from an input has been delivered.
  task automatic drain();
    int n;
    n = 0;
    while ((s_valid[0] && !s_taken[0]) || (s_valid[1] && !s_taken[1])) begin
      if (n == 20) begin
        flag("every_offered_word_taken", "a_word_still_offered_after_20_ready_cycles");
        break;
      end
      cyc(1'b0, 1'b0, 1'b1);
      n++;
    end
    cyc(1'b0, 1'b0, 1'b1);
    check_all_delivered();
  endtask

  initial begin
    process::self().srandom(32'd20261208);  // fixed seed: every run drives the same traffic
    $dumpfile("wave.vcd");
    $dumpvars;

    begin_test("reset_state");
    repeat (8) cyc(1'b0, 1'b0, 1'($urandom_range(1)));

    begin_test("single_input_stream");
    repeat (16) cyc(1'b1, 1'b0, 1'b1);  // input 0 alone: a new word every cycle, no bubble
    repeat (16) cyc(1'b0, 1'b1, 1'b1);  // then input 1 alone
    drain();

    begin_test("alternate_when_both_valid");
    repeat (20) cyc(1'b1, 1'b1, 1'b1);  // 0, 1, 0, 1, ... starting with input 0
    drain();

    begin_test("priority_follows_last_transfer");
    cyc(1'b1, 1'b0, 1'b1);              // input 0 alone completes a transfer
    repeat (2) cyc(1'b0, 1'b0, 1'b1);   // idle cycles do not change who goes next
    cyc(1'b1, 1'b1, 1'b1);              // tie: input 1 wins, because input 0 completed the last transfer
    cyc(1'b0, 1'b0, 1'b1);              // input 0's word from the tie, now alone, is taken
    repeat (2) cyc(1'b0, 1'b1, 1'b1);   // input 1 alone completes two transfers
    cyc(1'b1, 1'b1, 1'b1);              // tie: input 0 wins
    drain();

    begin_test("stall_holds_choice");
    cyc(1'b1, 1'b0, 1'b1);              // input 0 completes a transfer, so input 1 would win the next tie
    cyc(1'b1, 1'b0, 1'b0);              // input 0 offers its next word alone and the receiver stalls
    repeat (4) cyc(1'b0, 1'b1, 1'b0);   // input 1 becomes valid: input 0's word must stay on the output
    cyc(1'b0, 1'b1, 1'b1);              // input 0's waiting word is taken
    cyc(1'b1, 1'b1, 1'b1);              // tie: input 1 is served next
    cyc(1'b1, 1'b1, 1'b1);
    drain();

    begin_test("long_stall");
    repeat (3) cyc(1'b1, 1'b1, 1'b1);   // inputs 0, 1, 0 transfer, so input 1 is next
    repeat (40) cyc(1'b1, 1'b1, 1'b0);  // the receiver stalls: input 1's word must stay on the output
    repeat (10) cyc(1'b1, 1'b1, 1'b1);  // service resumes with input 1 and alternates
    drain();

    begin_test("reset_clears_waiting_word");
    cyc(1'b1, 1'b0, 1'b1);              // input 0 completes a transfer
    cyc(1'b1, 1'b0, 1'b0);              // input 0's next word waits on the output
    cyc(1'b1, 1'b1, 1'b0);
    check_all_delivered();
    apply_reset();                      // reset drops both offered words
    repeat (3) cyc(1'b0, 1'b1, 1'b1);   // nothing is waiting: input 1 alone is served from the first cycle
    drain();

    begin_test("reset_restores_priority");
    cyc(1'b1, 1'b0, 1'b1);              // input 0 completes a transfer, so input 1 would win the next tie
    cyc(1'b0, 1'b1, 1'b0);              // input 1's word waits on the output
    cyc(1'b1, 1'b1, 1'b0);
    check_all_delivered();
    apply_reset();                      // reset drops both offered words
    repeat (6) cyc(1'b1, 1'b1, 1'b1);   // input 0 wins the first tie after reset
    drain();

    begin_test("random_traffic");
    repeat (1500) cyc($urandom_range(9) < 7, $urandom_range(9) < 7, $urandom_range(9) < 6);
    repeat (500) cyc($urandom_range(9) < 2, $urandom_range(9) < 9, $urandom_range(9) < 8);
    repeat (500) cyc($urandom_range(9) < 5, $urandom_range(9) < 5, $urandom_range(9) < 2);
    drain();

    @(negedge clk);
    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    $display("DONE");
    $finish;
  end
endmodule
