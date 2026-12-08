// Hidden testbench for lru_cache, run with WAYS=4 and WAYS=3 (KEY_W=8, VAL_W=8). Requests change
// on falling edges. A monitor samples each request at the rising edge, applies it to a model (a
// key list ordered from least to most recently used), and checks the response just after the edge.
module tb_lru_checker #(
  parameter int    WAYS = 4,
  parameter string TAG  = "w4"
) (
  output logic finished
);
  logic       clk = 1'b0;
  logic       rst_n = 1'b0;
  logic       req_valid = 1'b0;
  logic       req_write = 1'b0;
  logic [7:0] req_key = '0;
  logic [7:0] req_wdata = '0;
  logic       resp_valid;
  logic       resp_hit;
  logic [7:0] resp_rdata;
  int         cycle = 0;

  lru_cache #(.WAYS(WAYS), .KEY_W(8), .VAL_W(8)) dut (
    .clk(clk), .rst_n(rst_n), .req_valid(req_valid), .req_write(req_write), .req_key(req_key),
    .req_wdata(req_wdata), .resp_valid(resp_valid), .resp_hit(resp_hit), .resp_rdata(resp_rdata)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  bit         active = 1'b0;
  logic [7:0] lru [$];           // keys, least recently used first
  logic [7:0] mval [logic [7:0]];
  string      cur;
  string      order [$];
  string      first_fail [string];

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  function automatic int find(logic [7:0] k);
    foreach (lru[i]) if (lru[i] == k) return i;
    return -1;
  endfunction

  always @(posedge clk) begin
    bit         v, w, hit;
    logic [7:0] k, d, e;
    int         idx;
    string      op;
    v = req_valid;
    w = req_write;
    k = req_key;
    d = req_wdata;
    #1;
    if (active) begin
      if (v) begin
        idx = find(k);
        hit = (idx >= 0);
        if (hit) e = mval[k];
        if (resp_valid !== 1'b1) flag("resp_valid:1", $sformatf("resp_valid:%b", resp_valid));
        else if (resp_hit !== hit) begin
          // Built with if/else: a ?: between string literals pads the shorter one with spaces.
          if (w) op = "write";
          else   op = "read";
          flag($sformatf("resp_hit:%b_for_%s_key:%02h", hit, op, k), $sformatf("resp_hit:%b", resp_hit));
        end
        else if (!w && hit && resp_rdata !== e)
          flag($sformatf("resp_rdata:%02h_for_key:%02h", e, k), $sformatf("resp_rdata:%02h", resp_rdata));
        if (hit) lru.delete(idx);
        if (hit || w) begin
          if (!hit && lru.size() == WAYS) mval.delete(lru.pop_front());
          lru.push_back(k);
        end
        if (w) mval[k] = d;
      end else if (resp_valid !== 1'b0) begin
        flag("resp_valid:0_with_no_request", $sformatf("resp_valid:%b", resp_valid));
      end
    end
  end

  task automatic begin_test(string name);
    active    = 1'b0;
    rst_n     = 1'b0;
    req_valid = 1'b0;
    lru.delete();
    mval.delete();
    repeat (2) @(posedge clk);
    #1;
    cur = {TAG, "_", name};
    order.push_back(cur);
    if (resp_valid !== 1'b0) flag("resp_valid:0_in_reset", $sformatf("resp_valid:%b", resp_valid));
    rst_n  = 1'b1;
    active = 1'b1;
  endtask

  task automatic req(bit w, logic [7:0] k, logic [7:0] d);
    @(negedge clk);
    req_valid = 1'b1;
    req_write = w;
    req_key   = k;
    req_wdata = d;
  endtask

  task automatic rd(logic [7:0] k); req(1'b0, k, 8'($urandom)); endtask
  task automatic wr(logic [7:0] k, logic [7:0] d); req(1'b1, k, d); endtask

  task automatic idle(int n);
    repeat (n) begin
      @(negedge clk);
      req_valid = 1'b0;
      req_write = 1'($urandom);
      req_key   = 8'($urandom);
      req_wdata = 8'($urandom);
    end
  endtask

  // Key i of a test: spread out so neighbouring keys differ in several bits.
  function automatic logic [7:0] key(int i); return 8'(i * 53 + 7); endfunction

  initial begin
    finished = 1'b0;

    begin_test("reset_empty");
    idle(3);
    for (int i = 0; i < 6; i++) rd(key(i));
    rd(8'h00);
    idle(4);

    begin_test("write_then_read");
    for (int i = 0; i < WAYS; i++) wr(key(i), 8'(i + 100));
    for (int i = WAYS - 1; i >= 0; i--) rd(key(i));
    idle(2);

    begin_test("evicts_lru");
    for (int i = 0; i < WAYS; i++) wr(key(i), 8'(i + 1));
    wr(key(WAYS), 8'hEE);
    for (int i = 0; i <= WAYS; i++) rd(key(i));
    idle(2);

    begin_test("read_refreshes");
    for (int i = 0; i < WAYS; i++) wr(key(i), 8'(i + 1));
    rd(key(0));
    wr(key(WAYS), 8'hEE);
    for (int i = 0; i <= WAYS; i++) rd(key(i));
    idle(2);

    begin_test("write_hit_refreshes");
    for (int i = 0; i < WAYS; i++) wr(key(i), 8'(i + 1));
    wr(key(0), 8'h5A);
    wr(key(WAYS), 8'hEE);
    for (int i = 0; i <= WAYS; i++) rd(key(i));
    idle(2);

    begin_test("read_miss_changes_nothing");
    for (int i = 0; i < WAYS; i++) wr(key(i), 8'(i + 1));
    rd(key(WAYS + 1));
    rd(key(WAYS + 2));
    wr(key(WAYS), 8'hEE);
    for (int i = 0; i <= WAYS + 2; i++) rd(key(i));
    idle(2);

    begin_test("back_to_back");
    for (int i = 0; i < 3 * WAYS; i++) begin
      wr(key(i % (WAYS + 1)), 8'($urandom));
      rd(key(i % (WAYS + 1)));
      rd(key((i + 2) % (WAYS + 1)));
    end
    idle(2);

    begin_test("random_ops");
    repeat (2000) begin
      if ($urandom_range(4) == 0) idle(1);
      else req($urandom_range(1), key($urandom_range(WAYS + 2)), 8'($urandom));
    end
    idle(2);

    foreach (order[i]) begin
      if (first_fail.exists(order[i])) $display("TEST %s FAIL %s", order[i], first_fail[order[i]]);
      else $display("TEST %s PASS", order[i]);
    end
    finished = 1'b1;
  end
endmodule

module tb;
  logic f4, f3;

  tb_lru_checker #(.WAYS(4), .TAG("w4")) c4 (.finished(f4));
  tb_lru_checker #(.WAYS(3), .TAG("w3")) c3 (.finished(f3));

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    wait (f4 && f3);
    $display("DONE");
    $finish;
  end
endmodule
