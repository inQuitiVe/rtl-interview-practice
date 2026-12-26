// Hidden testbench for id_reorder_nohol.
// Every test runs on two instances: SLOTS = 4 (ID_W = 2, DATA_W = 8), suffix _s4, and SLOTS = 3
// (ID_W = 3, DATA_W = 16), suffix _s3.
// All checks of the main problem's testbench apply. Inputs change on the falling edge. Each cycle
// the tb first applies the opposite rsp_ready and records rsp_valid/rsp_id/rsp_data, then applies
// the real rsp_ready and checks that they did not move. After the inputs settle it checks: req_ready
// against the model (1 exactly when a slot is free), mreq_valid = req_valid && req_ready, mreq_tag is
// a slot not in use, a response that was stalled at the last edge is still shown unchanged, and a
// shown response is one the rules allow (the oldest undelivered request of its ID, answered by
// memory, with that request's data). New here: right after each rising edge the model works out
// which responses are deliverable (answer in, no older undelivered request with the same ID); if a
// response was deliverable right after this edge and right after the one before, rsp_valid must be
// 1 in this cycle. The memory model answers only outstanding tags, each once, at least one edge
// after the request; every request gets distinct data. Each test ends with a drain: no requests,
// rsp_ready = 1, memory answers what is left, and every response must be delivered within
// 4 * SLOTS + 10 cycles of the later of the drain start and memory's last answer.

module reorder_unit #(
  parameter int    SLOTS  = 4,
  parameter int    ID_W   = 2,
  parameter int    DATA_W = 8,
  parameter string SFX    = "_s4"
);
  localparam int TAG_W = $clog2(SLOTS);
  localparam int NIDS  = 1 << ID_W;

  logic              clk = 1'b0;
  logic              rst_n = 1'b0;
  logic              req_valid = 1'b0;
  logic              req_ready;
  logic [ID_W-1:0]   req_id = '0;
  logic              mreq_valid;
  logic [TAG_W-1:0]  mreq_tag;
  logic              mrsp_valid = 1'b0;
  logic [TAG_W-1:0]  mrsp_tag = '0;
  logic [DATA_W-1:0] mrsp_data = '0;
  logic              rsp_valid;
  logic              rsp_ready = 1'b0;
  logic [ID_W-1:0]   rsp_id;
  logic [DATA_W-1:0] rsp_data;
  bit                done = 1'b0;
  int                cycle = 0;

  id_reorder_nohol #(.SLOTS(SLOTS), .ID_W(ID_W), .DATA_W(DATA_W)) dut (
    .clk(clk), .rst_n(rst_n),
    .req_valid(req_valid), .req_ready(req_ready), .req_id(req_id),
    .mreq_valid(mreq_valid), .mreq_tag(mreq_tag),
    .mrsp_valid(mrsp_valid), .mrsp_tag(mrsp_tag), .mrsp_data(mrsp_data),
    .rsp_valid(rsp_valid), .rsp_ready(rsp_ready), .rsp_id(rsp_id), .rsp_data(rsp_data)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  // Model. Requests are numbered in the order they are accepted (serial numbers).
  int                r_id   [int];
  int                r_tag  [int];
  logic [DATA_W-1:0] r_data [int];
  bit                r_ans  [int];
  int                outq [$];      // undelivered requests, oldest first
  int                memq [$];      // requests memory has not answered yet, oldest first
  int                owner [SLOTS]; // request using each slot, or -1
  int                nserial;
  bit                prev_stall;    // a response was shown and not taken at the last edge
  logic [ID_W-1:0]   prev_id;
  logic [DATA_W-1:0] prev_data;
  bit                dl_prev [int]; // deliverable right after the previous edge
  bit                need_valid;    // some response was deliverable right after both of the last two edges

  string       cur;
  string       order [$];
  string       first_fail [string];
  logic [31:0] rng = 32'h1234_5678 ^ 32'(SLOTS * 7919);

  function automatic int rnd(int n);
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return int'((rng >> 3) % 32'(n));
  endfunction

  function automatic int n_tests();
    return order.size();
  endfunction

  function automatic string test_name(int i);
    return order[i];
  endfunction

  function automatic string failmsg(string name);
    if (first_fail.exists(name)) return first_fail[name];
    return "";
  endfunction

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  // Called by the top-level watchdog if this unit has not finished in time.
  function automatic void timed_out();
    flag("test_finished_in_time", "watchdog_timeout");
  endfunction

  // Distinct data for any 2^DATA_W consecutive requests (odd multiplier).
  function automatic logic [DATA_W-1:0] data_of(int s);
    logic [31:0] x;
    x = 32'(s) * 32'd2654435761 + 32'd1013904223;
    return x[DATA_W-1:0];
  endfunction

  function automatic int oldest_of(int id);
    foreach (outq[i]) if (r_id[outq[i]] == id) return outq[i];
    return -1;
  endfunction

  // Memory's choice among the requests it has not answered: 0 random, 1 oldest, 2 youngest.
  function automatic int ans_pick(int policy);
    if (memq.size() == 0) return -1;
    case (policy)
      1:       return memq[0];
      2:       return memq[memq.size() - 1];
      default: return memq[rnd(memq.size())];
    endcase
  endfunction

  // Answer a given request only if memory still owes it (keeps the memory model legal if the DUT
  // misbehaved earlier in the test).
  function automatic int ans_if_owed(int s);
    foreach (memq[i]) if (memq[i] == s) return s;
    return -1;
  endfunction

  // Memory's choice among the requests it owes, never answering request ex.
  function automatic int ans_pick_but(int policy, int ex);
    int c [$];
    foreach (memq[i]) if (memq[i] != ex) c.push_back(memq[i]);
    if (c.size() == 0) return -1;
    case (policy)
      1:       return c[0];
      2:       return c[c.size() - 1];
      default: return c[rnd(c.size())];
    endcase
  endfunction

  // Right after a rising edge: which responses are deliverable now, and was one of them already
  // deliverable right after the previous edge?
  function automatic void update_deliverable();
    bit dl_now [int];
    need_valid = 1'b0;
    foreach (outq[i]) begin
      int s;
      s = outq[i];
      if (r_ans[s] && oldest_of(r_id[s]) == s) begin
        dl_now[s] = 1'b1;
        if (dl_prev.exists(s)) need_valid = 1'b1;
      end
    end
    dl_prev = dl_now;
  endfunction

  function automatic void accept(int rid, int tag);
    int s;
    s = nserial++;
    r_id[s]   = rid;
    r_tag[s]  = tag;
    r_data[s] = data_of(s);
    r_ans[s]  = 1'b0;
    outq.push_back(s);
    memq.push_back(s);
    if (tag >= 0 && tag < SLOTS) owner[tag] = s;
  endfunction

  function automatic void answered(int s);
    r_ans[s] = 1'b1;
    foreach (memq[i]) if (memq[i] == s) begin
      memq.delete(i);
      break;
    end
  endfunction

  function automatic void delivered(int s);
    foreach (outq[i]) if (outq[i] == s) begin
      outq.delete(i);
      break;
    end
    if (r_tag[s] >= 0 && r_tag[s] < SLOTS && owner[r_tag[s]] == s) owner[r_tag[s]] = -1;
  endfunction

  // Checks that a shown response is allowed: the oldest undelivered request of its ID, answered by
  // memory at an earlier edge or at the coming one (ans), shown with its own data.
  function automatic void check_shown(logic [ID_W-1:0] id, logic [DATA_W-1:0] data, int ans);
    int s;
    if ($isunknown(id)) begin
      flag("rsp_id:known_while_rsp_valid:1", $sformatf("rsp_id:%b", id));
      return;
    end
    s = oldest_of(int'(id));
    if (s < 0)
      flag($sformatf("rsp_valid:0(no_request_with_id_%0d_outstanding)", id), $sformatf("rsp_valid:1_rsp_id:%0d", id));
    else if (!r_ans[s] && ans != s)
      flag($sformatf("rsp_valid:0(oldest_id_%0d_request_not_answered_by_memory_yet)", id),
           $sformatf("rsp_valid:1_rsp_id:%0d_rsp_data:%0h", id, data));
    else if (data !== r_data[s])
      flag($sformatf("rsp_id:%0d_rsp_data:%0h(oldest_id_%0d_request)", id, r_data[s], id),
           $sformatf("rsp_id:%0d_rsp_data:%0h", id, data));
  endfunction

  // One clock cycle. rv/rid: offered request; rr: rsp_ready; ans: request memory answers (-1: none).
  task automatic step(bit rv, int rid, bit rr, int ans);
    logic              p_valid, s_ready, s_mv, s_valid;
    logic [ID_W-1:0]   p_id, s_id;
    logic [DATA_W-1:0] p_data, s_data;
    logic [TAG_W-1:0]  s_tag;
    bit                exp_ready;
    int                s;
    @(negedge clk);
    req_valid  = rv;
    req_id     = ID_W'(rv ? rid : rnd(NIDS));
    mrsp_valid = (ans >= 0);
    mrsp_tag   = (ans >= 0) ? TAG_W'(r_tag[ans]) : TAG_W'(rnd(SLOTS));
    mrsp_data  = (ans >= 0) ? r_data[ans] : DATA_W'(rnd(1 << 16));
    rsp_ready  = ~rr;
    #1;
    p_valid   = rsp_valid;
    p_id      = rsp_id;
    p_data    = rsp_data;
    rsp_ready = rr;
    #1;
    s_ready = req_ready;
    s_mv    = mreq_valid;
    s_tag   = mreq_tag;
    s_valid = rsp_valid;
    s_id    = rsp_id;
    s_data  = rsp_data;
    exp_ready = (outq.size() < SLOTS);
    if (s_valid !== p_valid || (p_valid === 1'b1 && (s_id !== p_id || s_data !== p_data)))
      flag("rsp_valid_rsp_id_rsp_data_independent_of_rsp_ready",
           $sformatf("rsp_ready:%b->%b_changed_rsp_valid:%b->%b_rsp_id:%0h->%0h_rsp_data:%0h->%0h",
                     ~rr, rr, p_valid, s_valid, p_id, s_id, p_data, s_data));
    if (s_ready !== exp_ready)
      flag($sformatf("req_ready:%b(%0d_of_%0d_slots_in_use)", exp_ready, outq.size(), SLOTS), $sformatf("req_ready:%b", s_ready));
    if (s_mv !== (rv && exp_ready))
      flag($sformatf("mreq_valid:%b(req_valid:%b)", rv && exp_ready, rv), $sformatf("mreq_valid:%b", s_mv));
    if (s_mv === 1'b1) begin
      if ($isunknown(s_tag) || int'(s_tag) >= SLOTS)
        flag($sformatf("mreq_tag:a_slot_below_%0d", SLOTS), $sformatf("mreq_tag:%0d", s_tag));
      else if (owner[s_tag] >= 0)
        flag("mreq_tag:a_free_slot", $sformatf("mreq_tag:%0d(still_in_use)", s_tag));
    end
    if (s_valid !== 1'b0 && s_valid !== 1'b1) flag("rsp_valid:0_or_1", $sformatf("rsp_valid:%b", s_valid));
    if (prev_stall && (s_valid !== 1'b1 || s_id !== prev_id || s_data !== prev_data))
      flag($sformatf("held_until_taken:rsp_valid:1_rsp_id:%0h_rsp_data:%0h", prev_id, prev_data),
           $sformatf("rsp_valid:%b_rsp_id:%0h_rsp_data:%0h", s_valid, s_id, s_data));
    if (s_valid === 1'b1) check_shown(s_id, s_data, ans);
    if (need_valid && s_valid !== 1'b1)
      flag("rsp_valid:1(a_response_was_deliverable_since_the_previous_cycle)", $sformatf("rsp_valid:%b", s_valid));
    @(posedge clk);
    if (ans >= 0) answered(ans);
    if (s_valid === 1'b1 && rr && !$isunknown(s_id)) begin
      s = oldest_of(int'(s_id));
      if (s >= 0) delivered(s);
    end
    if (rv && s_ready === 1'b1) accept(rid, (s_mv === 1'b1 && !$isunknown(s_tag)) ? int'(s_tag) : -1);
    prev_stall = (s_valid === 1'b1 && !rr);
    prev_id    = s_id;
    prev_data  = s_data;
    update_deliverable();
  endtask

  task automatic do_reset();
    @(negedge clk);
    rst_n      = 1'b0;
    req_valid  = 1'b0;
    mrsp_valid = 1'b0;
    rsp_ready  = 1'b0;
    outq.delete();
    memq.delete();
    for (int i = 0; i < SLOTS; i++) owner[i] = -1;
    prev_stall = 1'b0;
    dl_prev.delete();
    need_valid = 1'b0;
    repeat (2) @(posedge clk);
    #1;
    if (rsp_valid !== 1'b0) flag("rsp_valid:0_in_reset", $sformatf("rsp_valid:%b", rsp_valid));
    rst_n = 1'b1;
  endtask

  task automatic begin_test(string name);
    cur = {name, SFX};
    order.push_back(cur);
    do_reset();
  endtask

  // No new requests, upstream always ready, memory answers what is left (random order, random
  // gaps); then every response must be out within 4 * SLOTS + 10 cycles.
  task automatic drain();
    int budget, n;
    budget = 4 * SLOTS + 10;
    if (memq.size() == 0) step(1'b0, 0, 1'b1, -1);
    while (memq.size() > 0) begin
      if (rnd(3) == 0) step(1'b0, 0, 1'b1, -1);
      step(1'b0, 0, 1'b1, ans_pick(0));
    end
    n = 0;
    while (outq.size() > 0 && n < budget) begin
      step(1'b0, 0, 1'b1, -1);
      n++;
    end
    if (outq.size() > 0)
      flag($sformatf("every_response_delivered_within_%0d_cycles_of_last_answer", budget),
           $sformatf("%0d_still_undelivered", outq.size()));
    repeat (2) step(1'b0, 0, 1'b1, -1);
  endtask

  initial begin
    begin_test("ready_id_not_blocked");
    for (int r = 0; r < 2; r++) begin
      int slow, fast, s_slow;
      slow = r;
      fast = 1 - r;
      // The slow ID's request goes first; memory holds its answer back for a long time.
      s_slow = nserial;
      step(1'b1, slow, 1'b1, -1);
      // The other ID streams through the remaining slots with quick answers: its responses must
      // flow past the waiting one.
      for (int i = 0; i < 10 * SLOTS; i++) step(1'b1, fast, 1'b1, ans_pick_but(1, s_slow));
      // Same with random answer order, upstream stalls, and a second request of the slow ID that
      // must wait behind the first.
      step(1'b1, slow, 1'b1, ans_pick_but(1, s_slow));
      for (int i = 0; i < 10 * SLOTS; i++) step(1'b1, fast, rnd(4) != 0, ans_pick_but(0, s_slow));
      step(1'b0, 0, 1'b1, ans_if_owed(s_slow));
      drain();
    end
    // Several fast IDs behind one slow one.
    begin
      int s_slow;
      s_slow = nserial;
      step(1'b1, NIDS - 1, 1'b1, -1);
      for (int i = 0; i < 12 * SLOTS; i++)
        step(rnd(4) != 0, rnd(NIDS - 1), rnd(3) != 0, rnd(4) != 0 ? ans_pick_but(0, s_slow) : -1);
      step(1'b0, 0, 1'b1, ans_if_owed(s_slow));
      drain();
    end

    begin_test("same_id_still_ordered");
    // One ID, answered youngest first, with time between answers: no response may pass an older
    // one of its ID whose answer has not arrived.
    for (int r = 0; r < 3; r++) begin
      for (int i = 0; i < SLOTS; i++) step(1'b1, r % NIDS, 1'b1, -1);
      while (memq.size() > 0) begin
        step(1'b0, 0, 1'b1, ans_pick(2));
        repeat (2) step(1'b0, 0, 1'b1, -1);
      end
    end
    // Same-ID requests sitting in slots out of slot-number order: A (ID 0), B (ID 1), C (ID 0);
    // B leaves and D (ID 0) reuses a slot; then D is answered before C and must still wait for C.
    repeat (SLOTS + 3) step(1'b0, 0, 1'b1, -1);
    begin
      int sa, sb, sc, sd;
      sa = nserial;
      step(1'b1, 0, 1'b0, -1);
      sb = nserial;
      step(1'b1, 1, 1'b0, -1);
      sc = nserial;
      step(1'b1, 0, 1'b0, -1);
      step(1'b0, 0, 1'b1, ans_if_owed(sb));
      repeat (3) step(1'b0, 0, 1'b1, -1);
      sd = nserial;
      step(1'b1, 0, 1'b1, ans_if_owed(sa));
      repeat (3) step(1'b0, 0, 1'b1, -1);
      step(1'b0, 0, 1'b1, ans_if_owed(sd));
      repeat (4) step(1'b0, 0, 1'b1, -1);
      step(1'b0, 0, 1'b1, ans_if_owed(sc));
      repeat (4) step(1'b0, 0, 1'b1, -1);
    end
    // Two IDs interleaved, each answered in reverse, with stalls.
    for (int i = 0; i < SLOTS; i++) step(1'b1, i % 2, 1'b1, -1);
    while (memq.size() > 0) begin
      step(1'b0, 0, rnd(2), ans_pick(2));
      step(1'b0, 0, 1'b1, -1);
    end
    // A stream of two IDs with random answers and stalls, so slots are reused in every order.
    for (int i = 0; i < 20 * SLOTS; i++) step(1'b1, rnd(2), rnd(4) != 0, rnd(3) != 0 ? ans_pick(0) : -1);
    drain();

    begin_test("random_traffic_nohol");
    for (int ph = 0; ph < 8; ph++) begin
      int p_req, p_ans, p_rdy, pol, nid, s_slow;
      p_req = (ph % 4 == 0) ? 90 : 20 + rnd(70);
      p_ans = 20 + rnd(80);
      p_rdy = (ph % 4 == 1) ? 100 : 10 + rnd(90);
      pol   = rnd(3);
      nid   = (ph % 3 == 0) ? 2 : NIDS;
      s_slow = -1;
      for (int i = 0; i < 250; i++) begin
        int a;
        // Now and then one request is kept waiting in memory for a while.
        if (s_slow < 0 && memq.size() > 0 && rnd(40) == 0) s_slow = memq[0];
        if (s_slow >= 0 && rnd(30) == 0) begin
          a = ans_if_owed(s_slow);
          s_slow = -1;
        end else begin
          a = (rnd(100) < p_ans) ? ans_pick_but(pol, s_slow) : -1;
        end
        step(rnd(100) < p_req, rnd(nid), rnd(100) < p_rdy, a);
      end
      drain();
    end

    done = 1'b1;
  end
endmodule

module tb;
  reorder_unit #(.SLOTS(4), .ID_W(2), .DATA_W(8),  .SFX("_s4")) u4 ();
  reorder_unit #(.SLOTS(3), .ID_W(3), .DATA_W(16), .SFX("_s3")) u3 ();

  function automatic void report(string n, string m);
    if (m == "") $display("TEST %s PASS", n);
    else         $display("TEST %s FAIL %s", n, m);
  endfunction

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    // Watchdog: about five times the normal run length.
    for (int t = 0; t < 30000 && !(u4.done && u3.done); t++) #10;
    if (!u4.done) u4.timed_out();
    if (!u3.done) u3.timed_out();
    for (int i = 0; i < u4.n_tests(); i++) begin
      report(u4.test_name(i), u4.failmsg(u4.test_name(i)));
      report(u3.test_name(i), u3.failmsg(u3.test_name(i)));
    end
    $display("DONE");
    $finish;
  end
endmodule
