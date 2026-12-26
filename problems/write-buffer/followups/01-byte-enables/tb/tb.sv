// Hidden testbench for write_buffer_be. Every test runs on two instances: DEPTH = 4 with
// DATA_W = 32 (test names end in _d4w32) and DEPTH = 3 with DATA_W = 16 (_d3w16); ADDR_W = 8.
// Inputs are driven on the falling edge; one time unit later every output is checked against a
// model: in_ready, mem_valid and rd_hit in every cycle; mem_addr, mem_be and the enabled bytes
// of mem_data whenever a write is held; and each byte of rd_data whose rd_hit bit should be 1.
// The model is a queue of the held writes, oldest first, updated at each rising edge.

module wbe_unit #(
  parameter int          D    = 4,
  parameter int          DW   = 32,
  parameter string       TAG  = "d4w32",
  parameter logic [31:0] SEED = 32'h1234_5678
);
  localparam int AW = 8;
  localparam int NB = DW / 8;

  logic          clk = 1'b0;
  logic          rst_n = 1'b0;
  logic          in_valid = 1'b0;
  logic          in_ready;
  logic [AW-1:0] in_addr = '0;
  logic [DW-1:0] in_data = '0;
  logic [NB-1:0] in_be = '1;
  logic          mem_valid;
  logic          mem_ready = 1'b0;
  logic [AW-1:0] mem_addr;
  logic [DW-1:0] mem_data;
  logic [NB-1:0] mem_be;
  logic [AW-1:0] rd_addr = '0;
  logic [NB-1:0] rd_hit;
  logic [DW-1:0] rd_data;
  bit            done = 1'b0;
  int            cycle = 0;

  write_buffer_be #(.DEPTH(D), .ADDR_W(AW), .DATA_W(DW)) dut (
    .clk(clk), .rst_n(rst_n),
    .in_valid(in_valid), .in_ready(in_ready), .in_addr(in_addr), .in_data(in_data), .in_be(in_be),
    .mem_valid(mem_valid), .mem_ready(mem_ready), .mem_addr(mem_addr), .mem_data(mem_data), .mem_be(mem_be),
    .rd_addr(rd_addr), .rd_hit(rd_hit), .rd_data(rd_data)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  localparam logic [AW-1:0] X = 8'h3c, Y = 8'ha5, Z = 8'h07, NONE = 8'h99;
  localparam logic [NB-1:0] ALL = '1;

  typedef struct {
    logic [AW-1:0] a;
    logic [DW-1:0] d;
    logic [NB-1:0] be;
  } wr_t;

  wr_t           q [$];        // model: held writes, oldest first
  logic [7:0]    seq;          // directed writes: every byte of every write is distinct
  logic [31:0]   rng = SEED;
  string         cur;
  string         order [$];
  string         first_fail [string];

  function automatic int rnd(int n);
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return int'((rng >> 4) % 32'(n));
  endfunction

  function automatic bit chance(int pct);
    return rnd(100) < pct;
  endfunction

  function automatic logic [DW-1:0] rnd_data();
    logic [DW-1:0] v;
    for (int b = 0; b < NB; b++) v[8*b +: 8] = 8'(rnd(256));
    return v;
  endfunction

  function automatic logic [NB-1:0] rnd_be();
    logic [NB-1:0] v;
    if (chance(30)) return ALL;
    do v = NB'(rnd(1 << NB)); while (v == '0);
    return v;
  endfunction

  function automatic logic [NB-1:0] onehot(int b);
    return NB'(1) << b;
  endfunction

  function automatic logic [DW-1:0] nd();
    logic [DW-1:0] v;
    for (int b = 0; b < NB; b++) begin
      seq = seq + 8'd1;
      v[8*b +: 8] = seq;
    end
    return v;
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

  // Hex bytes from the most significant down; bytes outside the mask print as --.
  function automatic string bytes(logic [DW-1:0] v, logic [NB-1:0] m);
    string s;
    s = "";
    for (int b = NB - 1; b >= 0; b--) s = {s, m[b] ? $sformatf("%02h", v[8*b +: 8]) : "--"};
    return s;
  endfunction

  function automatic logic [DW-1:0] mask(logic [NB-1:0] m);
    logic [DW-1:0] v;
    for (int b = 0; b < NB; b++) v[8*b +: 8] = {8{m[b]}};
    return v;
  endfunction

  // Every output against the model, after the inputs of this cycle have settled.
  function automatic void check();
    bit            exp_ready, exp_valid;
    logic [NB-1:0] exp_hit;
    logic [DW-1:0] exp_data;
    exp_ready = (q.size() < D);
    exp_valid = (q.size() != 0);
    exp_hit   = '0;
    exp_data  = '0;
    foreach (q[i]) begin
      if (q[i].a == rd_addr) begin
        for (int b = 0; b < NB; b++) begin
          if (q[i].be[b]) begin
            exp_hit[b]         = 1'b1;
            exp_data[8*b +: 8] = q[i].d[8*b +: 8];  // later entries are younger: the last one wins
          end
        end
      end
    end
    if (in_ready !== exp_ready) flag($sformatf("in_ready=%b", exp_ready), $sformatf("in_ready=%b", in_ready));
    if (mem_valid !== exp_valid) flag($sformatf("mem_valid=%b", exp_valid), $sformatf("mem_valid=%b", mem_valid));
    else if (exp_valid && (mem_addr !== q[0].a || mem_be !== q[0].be || (mem_data & mask(q[0].be)) !== (q[0].d & mask(q[0].be))))
      flag($sformatf("mem_addr=%02h,mem_be=%b,mem_data=%s", q[0].a, q[0].be, bytes(q[0].d, q[0].be)),
           $sformatf("mem_addr=%02h,mem_be=%b,mem_data=%s", mem_addr, mem_be, bytes(mem_data, ALL)));
    if (rd_hit !== exp_hit)
      flag($sformatf("rd_addr=%02h:rd_hit=%b", rd_addr, exp_hit), $sformatf("rd_addr=%02h:rd_hit=%b", rd_addr, rd_hit));
    else if ((rd_data & mask(exp_hit)) !== (exp_data & mask(exp_hit)))
      flag($sformatf("rd_addr=%02h:rd_data=%s", rd_addr, bytes(exp_data, exp_hit)),
           $sformatf("rd_addr=%02h:rd_data=%s", rd_addr, bytes(rd_data, ALL)));
  endfunction

  // One clock cycle: drive on the falling edge, check, then apply the rising edge to the model.
  task automatic cyc(bit iv, logic [AW-1:0] ia, logic [DW-1:0] id, logic [NB-1:0] ib, bit mr,
                     logic [AW-1:0] ra, output bit taken);
    wr_t w;
    bit pop;
    @(negedge clk);
    in_valid  = iv;
    in_addr   = ia;
    in_data   = id;
    in_be     = ib;
    mem_ready = mr;
    rd_addr   = ra;
    #1;
    check();
    @(posedge clk);
    pop   = mr && (q.size() != 0);
    taken = iv && (q.size() < D);
    if (pop) void'(q.pop_front());
    w.a = ia;
    w.d = id;
    w.be = ib;
    if (taken) q.push_back(w);
  endtask

  task automatic idle(bit mr, logic [AW-1:0] ra);
    bit t;
    cyc(1'b0, AW'(rnd(256)), rnd_data(), NB'(rnd(1 << NB)), mr, ra, t);
  endtask

  task automatic wr(logic [AW-1:0] a, logic [NB-1:0] be, bit mr, logic [AW-1:0] ra);
    bit t;
    cyc(1'b1, a, nd(), be, mr, ra, t);
  endtask

  // Offer one write until it is accepted; mem_ready is 1 with probability pmr.
  task automatic send(logic [AW-1:0] a, logic [NB-1:0] be, int pmr, logic [AW-1:0] ra);
    bit            t;
    logic [DW-1:0] d;
    d = nd();
    do cyc(1'b1, a, d, be, chance(pmr), ra, t); while (!t);
  endtask

  task automatic drain_all(logic [AW-1:0] ra);
    while (q.size() != 0) idle(1'b1, ra);
    idle(1'b1, ra);
  endtask

  // Drain one write per two cycles, looking up ra in every cycle.
  task automatic drain_slowly(logic [AW-1:0] ra);
    while (q.size() != 0) begin
      idle(1'b1, ra);
      idle(1'b0, ra);
    end
  endtask

  // Move the storage position of the next write by k slots, leaving the buffer empty.
  task automatic rotate(int k);
    bit t;
    for (int i = 0; i < k; i++) cyc(1'b1, AW'(8'he0 + i), nd(), ALL, 1'b1, NONE, t);
    drain_all(NONE);
  endtask

  task automatic do_reset();
    @(negedge clk);
    rst_n     = 1'b0;
    in_valid  = 1'b0;
    mem_ready = 1'b0;
    q.delete();
    repeat (2) @(posedge clk);
    #1;
    rst_n = 1'b1;
  endtask

  task automatic begin_test(string name);
    cur = {name, "_", TAG};
    order.push_back(cur);
    do_reset();
  endtask

  initial begin
    seq = 8'h00;

    begin_test("reset_state");
    idle(1'b0, X);
    idle(1'b1, 8'h00);
    wr(X, ALL, 1'b0, X);
    wr(X, onehot(0), 1'b0, X);
    idle(1'b0, X);
    do_reset();                 // reset while writes are held: they are gone
    idle(1'b0, X);
    idle(1'b1, 8'h00);
    wr(Z, onehot(NB - 1), 1'b0, X);
    idle(1'b0, Z);
    drain_all(Z);

    begin_test("drain_keeps_byte_enables");
    // Writes to one address with different enables, back to back: each drains on its own.
    for (int r = 0; r < 3; r++) begin
      send(X, onehot(0), 40, X);
      send(X, onehot(NB - 1), 40, X);
      send(X, ALL, 40, X);
      send(Y, onehot(1), 40, X);
      send(X, onehot(1) | onehot(0), 40, Y);
      send(X, onehot(1), 40, X);
    end
    while (q.size() != 0) idle(chance(50), X);
    idle(1'b1, X);

    begin_test("per_byte_merge");
    for (int off = 0; off < D; off++) begin
      rotate(off);
      // Different stores to X, each writing a different byte, with a full-word store to Y between.
      wr(X, onehot(0), 1'b0, X);
      wr(Y, ALL, 1'b0, X);
      wr(X, onehot(NB - 1), 1'b0, X);
      if (D >= 4 && NB >= 3) wr(X, onehot(1), 1'b0, X);
      idle(1'b0, X);
      idle(1'b0, Y);
      idle(1'b0, NONE);
      drain_slowly(X);
      idle(1'b0, X);
    end

    begin_test("youngest_per_byte");
    for (int off = 0; off < D; off++) begin
      rotate(off);
      // Overlapping enables: for each byte the youngest store that writes it must win.
      if (NB == 4) begin
        wr(X, NB'(4'b0011), 1'b0, X);
        wr(X, NB'(4'b0110), 1'b0, X);
        wr(X, NB'(4'b1100), 1'b0, X);
        if (D >= 4) wr(X, NB'(4'b0001), 1'b0, X);
      end else begin
        wr(X, ALL, 1'b0, X);
        wr(X, onehot(0), 1'b0, X);
        wr(X, onehot(NB - 1), 1'b0, X);
      end
      idle(1'b0, X);
      drain_slowly(X);
      idle(1'b0, X);
    end
    // Streaming stores of random widths to X while older ones drain.
    for (int i = 0; i < 12 * D; i++) send(chance(80) ? X : Y, rnd_be(), (i % 3 == 0) ? 70 : 30, X);
    drain_slowly(X);

    begin_test("uncovered_byte_misses");
    wr(X, onehot(0), 1'b0, X);  // only byte 0 of X is covered
    idle(1'b0, X);
    wr(Y, ALL, 1'b0, X);        // a full store to another address covers nothing of X
    idle(1'b0, X);
    idle(1'b0, Y);
    wr(X, onehot(NB - 1), 1'b0, X);
    idle(1'b0, X);
    idle(1'b1, X);              // the byte 0 store drains
    idle(1'b0, X);
    idle(1'b1, X);
    idle(1'b1, X);              // the last store to X drains
    idle(1'b0, X);
    idle(1'b0, NONE);
    drain_all(X);

    begin_test("random_traffic");
    begin
      automatic int pin [4] = '{60, 85, 30, 70};
      automatic int pmr [4] = '{50, 30, 85, 70};
      automatic int len [4] = '{700, 500, 400, 600};
      for (int p = 0; p < 4; p++) begin
        for (int c = 0; c < len[p]; c++) begin
          bit            t;
          logic [AW-1:0] ra;
          ra = chance(90) ? AW'(8'h10 + rnd(4)) : AW'(rnd(256));
          cyc(chance(pin[p]), AW'(8'h10 + rnd(4)), rnd_data(), rnd_be(), chance(pmr[p]), ra, t);
        end
      end
      while (q.size() != 0) idle(chance(50), AW'(8'h10 + rnd(4)));
      idle(1'b1, 8'h10);
    end

    done = 1'b1;
  end
endmodule

module tb;
  wbe_unit #(.D(4), .DW(32), .TAG("d4w32"), .SEED(32'h2468_ace1)) u4 ();
  wbe_unit #(.D(3), .DW(16), .TAG("d3w16"), .SEED(32'h1357_bdf9)) u3 ();

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    while (!(u4.done && u3.done)) #10;
    for (int i = 0; i < u4.n_tests(); i++) begin
      string n;
      string m;
      n = u4.test_name(i);
      m = u4.failmsg(n);
      if (m == "") $display("TEST %s PASS", n);
      else         $display("TEST %s FAIL %s", n, m);
    end
    for (int i = 0; i < u3.n_tests(); i++) begin
      string n;
      string m;
      n = u3.test_name(i);
      m = u3.failmsg(n);
      if (m == "") $display("TEST %s PASS", n);
      else         $display("TEST %s FAIL %s", n, m);
    end
    $display("DONE");
    $finish;
  end
endmodule
