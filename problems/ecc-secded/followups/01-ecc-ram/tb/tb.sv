// Hidden testbench for ecc_ram (DEPTH = 16).
// Requests and fault injections are driven on the falling edge. A monitor samples every port at
// each rising edge, as the DUT does. It keeps a model of every stored word: clean, holding one
// injected flip, holding one flip that a read may have written back, or uncorrectable. Each read's
// expected response is fixed when the read is accepted (requests take effect in order), and every
// response and wr_error pulse is checked against its 4-cycle window. The tb never assumes a
// codeword layout: faults are injected by codeword bit index, and the sweeps cover all 39 bits.
module tb;
  localparam int DEPTH = 16;
  localparam int AW    = 4;

  logic          clk = 1'b0;
  logic          rst_n = 1'b0;
  logic          req_valid = 1'b0;
  logic          req_ready;
  logic          req_write = 1'b0;
  logic [AW-1:0] req_addr = '0;
  logic [31:0]   req_wdata = '0;
  logic [3:0]    req_wstrb = '0;
  logic          rd_valid;
  logic [31:0]   rd_data;
  logic          rd_corrected;
  logic          rd_uncorrectable;
  logic          wr_error;
  logic          inj_valid = 1'b0;
  logic [AW-1:0] inj_addr = '0;
  logic [38:0]   inj_mask = '0;
  int            cycle = 0;

  ecc_ram #(.DEPTH(DEPTH), .AW(AW)) dut (
    .clk(clk), .rst_n(rst_n),
    .req_valid(req_valid), .req_ready(req_ready), .req_write(req_write), .req_addr(req_addr),
    .req_wdata(req_wdata), .req_wstrb(req_wstrb),
    .rd_valid(rd_valid), .rd_data(rd_data), .rd_corrected(rd_corrected),
    .rd_uncorrectable(rd_uncorrectable), .wr_error(wr_error),
    .inj_valid(inj_valid), .inj_addr(inj_addr), .inj_mask(inj_mask)
  );

  always #5 clk = ~clk;
  always @(posedge clk) cycle <= cycle + 1;

  // Model of each stored word.
  localparam int S_NONE   = 0;  // never written (or unknown): reads of it are not checked
  localparam int S_CLEAN  = 1;
  localparam int S_SINGLE = 2;  // one injected flip, not read since
  localparam int S_MAYBE  = 3;  // one flip that a read may have written back
  localparam int S_DOUBLE = 4;  // two flips: uncorrectable

  int          st    [DEPTH];
  logic [31:0] mdata [DEPTH];
  logic [38:0] mflip [DEPTH];

  typedef struct packed {
    int          acc;   // cycle of the accepting edge
    int          kind;  // state of the word when the read was accepted
    int          addr;
    logic [31:0] data;
  } rd_exp_t;

  rd_exp_t     rdq [$];
  int          wrq [$];    // accepting edges of partial writes that must raise wr_error
  int          last_ref;   // last accepting edge, or the edge before reset was released
  bit          took;       // the last rising edge accepted the offered request
  bit          active = 1'b0;
  string       cur;
  string       order [$];
  string       first_fail [string];
  logic [31:0] rng = 32'h1ecc_5ec0;

  function automatic void flag(string expected, string got);
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", cycle, expected, got);
  endfunction

  function automatic logic [31:0] rnd32();
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return rng;
  endfunction

  function automatic int rnd(int n);
    return int'(rnd32() % 32'(n));
  endfunction

  function automatic logic [31:0] merge(logic [31:0] old, logic [31:0] wd, logic [3:0] ws);
    for (int k = 0; k < 4; k++) if (ws[k]) old[8*k +: 8] = wd[8*k +: 8];
    return old;
  endfunction

  function automatic logic [38:0] bit_mask(int p);
    return 39'(1) << p;
  endfunction

  // A mask with two different random bits set.
  function automatic logic [38:0] two_bits();
    int p, q;
    p = rnd(39);
    q = rnd(38);
    if (q >= p) q++;
    return bit_mask(p) | bit_mask(q);
  endfunction

  function automatic void check_read(rd_exp_t x);
    string where, got;
    where = $sformatf("read_addr%0d_from_cycle%0d", x.addr, x.acc);
    got   = $sformatf("data=%h,corrected=%b,uncorrectable=%b", rd_data, rd_corrected, rd_uncorrectable);
    case (x.kind)
      S_CLEAN:
        if (rd_data !== x.data || rd_corrected !== 1'b0 || rd_uncorrectable !== 1'b0)
          flag($sformatf("%s:data=%h,corrected=0,uncorrectable=0", where, x.data), got);
      S_SINGLE:
        if (rd_data !== x.data || rd_corrected !== 1'b1 || rd_uncorrectable !== 1'b0)
          flag($sformatf("%s:data=%h,corrected=1,uncorrectable=0", where, x.data), got);
      S_MAYBE:
        if (rd_data !== x.data || (rd_corrected !== 1'b0 && rd_corrected !== 1'b1) || rd_uncorrectable !== 1'b0)
          flag($sformatf("%s:data=%h,corrected=0_or_1,uncorrectable=0", where, x.data), got);
      S_DOUBLE:
        if (rd_corrected !== 1'b0 || rd_uncorrectable !== 1'b1)
          flag($sformatf("%s:corrected=0,uncorrectable=1", where),
               $sformatf("corrected=%b,uncorrectable=%b", rd_corrected, rd_uncorrectable));
      default: ;
    endcase
  endfunction

  // Model update for a request accepted at edge e (requests take effect in this order).
  function automatic void accept(int e);
    int      a;
    rd_exp_t x;
    a = int'(req_addr);
    last_ref = e;
    if (req_write !== 1'b1) begin
      x.acc  = e;
      x.kind = st[a];
      x.addr = a;
      x.data = mdata[a];
      rdq.push_back(x);
      if (st[a] == S_SINGLE) st[a] = S_MAYBE;  // the read may write the corrected word back
    end else if (req_wstrb == 4'b1111) begin
      st[a]    = S_CLEAN;
      mdata[a] = req_wdata;
      mflip[a] = '0;
    end else if (st[a] == S_DOUBLE) begin
      wrq.push_back(e);                        // word unchanged, one wr_error pulse
    end else if (st[a] != S_NONE) begin
      st[a]    = S_CLEAN;
      mdata[a] = merge(mdata[a], req_wdata, req_wstrb);
      mflip[a] = '0;
    end
  endfunction

  function automatic void apply_injection(int a, logic [38:0] m);
    logic [38:0] f;
    f = mflip[a] ^ m;
    if ((st[a] == S_CLEAN || st[a] == S_SINGLE) && ($countones(f) == 1 || $countones(f) == 2)) begin
      st[a]    = ($countones(f) == 1) ? S_SINGLE : S_DOUBLE;
      mflip[a] = f;
    end else begin
      st[a] = S_NONE;  // not a state the tb creates on purpose; stop checking this word
    end
  endfunction

  // Monitor: everything is sampled at the rising edge, with the values of the cycle it ends.
  always @(posedge clk) begin
    if (active) begin
      int e;
      e = cycle;
      if (rd_valid !== 1'b0 && rd_valid !== 1'b1) flag("rd_valid:0_or_1", $sformatf("rd_valid:%b", rd_valid));
      if (wr_error !== 1'b0 && wr_error !== 1'b1) flag("wr_error:0_or_1", $sformatf("wr_error:%b", wr_error));
      if (rd_valid === 1'b1) begin
        if (rdq.size() == 0) flag("rd_valid:0_no_read_waiting", "rd_valid:1");
        else begin
          check_read(rdq[0]);
          rdq.delete(0);
        end
      end
      if (wr_error === 1'b1) begin
        if (wrq.size() == 0) flag("wr_error:0_no_partial_write_over_uncorrectable_word", "wr_error:1");
        else wrq.delete(0);
      end
      if (rdq.size() != 0 && e - rdq[0].acc >= 4) begin
        flag($sformatf("rd_valid:1_within_4_cycles_of_read_accepted_at_cycle%0d", rdq[0].acc), "no_response");
        rdq.delete(0);
      end
      if (wrq.size() != 0 && e - wrq[0] >= 4) begin
        flag($sformatf("wr_error:1_within_4_cycles_of_partial_write_accepted_at_cycle%0d", wrq[0]), "wr_error:0");
        wrq.delete(0);
      end
      if (req_ready !== 1'b1 && e - last_ref >= 4)
        flag("req_ready:1_from_4th_cycle_after_accept_or_reset", $sformatf("req_ready:%b", req_ready));
      took = (req_valid === 1'b1 && req_ready === 1'b1);
      if (took) accept(e);
      if (inj_valid === 1'b1) apply_injection(int'(inj_addr), inj_mask);
    end
  end

  task automatic idle(int n);
    repeat (n) @(negedge clk);
  endtask

  // Called at a falling edge. Offers one request and holds it until it is accepted; returns at the
  // falling edge after the accepting rising edge, so the next call can follow with no idle cycle.
  task automatic req(bit wr, int a, logic [31:0] wd, logic [3:0] ws);
    int n;
    req_valid = 1'b1;
    req_write = wr;
    req_addr  = AW'(a);
    req_wdata = wr ? wd : rnd32();
    req_wstrb = wr ? ws : 4'(rnd(16));
    n = 0;
    do begin
      @(negedge clk);
      n++;
    end while (!took && n < 12);  // a stuck req_ready is flagged by the monitor
    req_valid = 1'b0;
    req_write = 1'(rnd(2));
    req_addr  = AW'(rnd(DEPTH));
    req_wdata = rnd32();
    req_wstrb = 4'(rnd(16));
  endtask

  task automatic rd(int a);
    req(1'b0, a, '0, '0);
  endtask

  task automatic wr_full(int a, logic [31:0] d);
    req(1'b1, a, d, 4'b1111);
  endtask

  task automatic wr_part(int a, logic [31:0] d, logic [3:0] s);
    req(1'b1, a, d, s);
  endtask

  // Called at a falling edge with no request offered: waits until the module is idle (the next
  // rising edge is at least the 5th after the last accepting edge), then injects for one edge.
  task automatic inject(int a, logic [38:0] m);
    while (cycle - last_ref < 5) @(negedge clk);
    inj_valid = 1'b1;
    inj_addr  = AW'(a);
    inj_mask  = m;
    @(negedge clk);
    inj_valid = 1'b0;
    inj_addr  = AW'(rnd(DEPTH));
    inj_mask  = 39'({rnd32(), rnd32()});
  endtask

  // One random request to an address below n (only to words already written).
  task automatic random_req(int n);
    int a, r;
    a = rnd(n);
    r = rnd(100);
    if (r < 40)      rd(a);
    else if (r < 65) wr_full(a, rnd32());
    else             wr_part(a, rnd32(), 4'(1 + rnd(14)));
  endtask

  // A legal random injection: one or two flips into a clean word, or a second flip into a word
  // with one flip that has not been read since.
  task automatic random_inject();
    for (int t = 0; t < 4; t++) begin
      int a, p;
      a = rnd(DEPTH);
      if (st[a] == S_CLEAN) begin
        inject(a, (rnd(2) == 1) ? two_bits() : bit_mask(rnd(39)));
        return;
      end
      if (st[a] == S_SINGLE) begin
        p = rnd(39);
        while (mflip[a][p]) p = rnd(39);
        inject(a, bit_mask(p));
        return;
      end
    end
  endtask

  // Let every outstanding response arrive (each is due within 4 cycles).
  task automatic drain();
    idle(6);
  endtask

  task automatic begin_test(string name);
    @(negedge clk);
    active    = 1'b0;
    rst_n     = 1'b0;
    req_valid = 1'b0;
    inj_valid = 1'b0;
    took      = 1'b0;
    rdq.delete();
    wrq.delete();
    for (int i = 0; i < DEPTH; i++) begin
      st[i]    = S_NONE;
      mdata[i] = '0;
      mflip[i] = '0;
    end
    cur = name;
    order.push_back(cur);
    repeat (2) @(posedge clk);
    #1;
    if (rd_valid !== 1'b0 || wr_error !== 1'b0)
      flag("rd_valid:0_wr_error:0_in_reset", $sformatf("rd_valid:%b_wr_error:%b", rd_valid, wr_error));
    @(negedge clk);
    rst_n    = 1'b1;
    last_ref = cycle - 1;  // the next rising edge is the first one after reset is released
    active   = 1'b1;
  endtask

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;

    begin_test("full_write_read_back");
    for (int a = 0; a < DEPTH; a++) wr_full(a, rnd32());
    for (int a = 0; a < DEPTH; a++) rd(a);
    idle(3);
    for (int a = 0; a < DEPTH; a += 3) begin
      wr_full(a, rnd32());
      idle(1);
      rd(a);
      idle(2);
    end
    wr_full(5, '0);
    rd(5);
    wr_full(5, '1);
    rd(5);
    drain();

    begin_test("partial_write_merges_bytes");
    for (int s = 1; s < 15; s++) begin
      wr_full(s, rnd32());
      wr_part(s, rnd32(), 4'(s));
      rd(s);
      idle(1);
    end
    wr_full(0, 32'h0123_4567);
    wr_part(0, 32'haaaa_aaaa, 4'b0101);
    wr_part(0, 32'h5555_5555, 4'b1000);
    rd(0);
    wr_part(0, rnd32(), 4'b0010);
    idle(2);
    rd(0);
    drain();

    begin_test("read_corrects_single_error");
    for (int p = 0; p < 39; p++) begin
      int a;
      a = p % DEPTH;
      wr_full(a, rnd32());
      inject(a, bit_mask(p));
      rd(a);
      rd(a);  // the first read may or may not have written the corrected word back
    end
    drain();

    begin_test("read_flags_double_error");
    for (int k = 0; k < 78; k++) begin
      int          a;
      logic [38:0] m;
      a = k % DEPTH;
      m = (k < 39) ? (bit_mask(k) | bit_mask((k + 1) % 39)) : two_bits();
      wr_full(a, rnd32());
      if (k % 3 == 2) begin
        // the two flips arrive at different times
        for (int p = 0; p < 39; p++) if (m[p]) inject(a, bit_mask(p));
      end else begin
        inject(a, m);
      end
      rd(a);
      rd(a);  // a read leaves an uncorrectable word as it is
    end
    drain();

    begin_test("partial_write_cleans_single_error");
    // Every bit position, once with strobe 0001 and once with 1110, so that every data bit is
    // flipped once in a byte that the partial write does not replace.
    for (int p = 0; p < 39; p++) begin
      for (int v = 0; v < 2; v++) begin
        int a;
        a = (2 * p + v) % DEPTH;
        wr_full(a, rnd32());
        inject(a, bit_mask(p));
        wr_part(a, rnd32(), (v == 1) ? 4'b1110 : 4'b0001);
        rd(a);
      end
    end
    drain();

    begin_test("partial_write_over_double_error_keeps_word");
    for (int k = 0; k < 16; k++) begin
      wr_full(k, rnd32());
      inject(k, two_bits());
      wr_part(k, rnd32(), 4'(1 + k % 14));
      rd(k);
      idle(k % 3);
      wr_part(k, rnd32(), 4'(14 - k % 14));
      rd(k);
    end
    drain();

    begin_test("full_write_repairs_double_error");
    for (int k = 0; k < 16; k++) begin
      wr_full(k, rnd32());
      inject(k, two_bits());
      wr_full(k, rnd32());
      rd(k);
      wr_part(k, rnd32(), 4'(1 + (k * 5) % 14));
      rd(k);
    end
    drain();

    begin_test("back_to_back_requests");
    for (int a = 0; a < 4; a++) wr_full(a, rnd32());
    inject(1, bit_mask(rnd(39)));
    inject(3, two_bits());
    for (int k = 0; k < 300; k++) random_req(4);  // no idle cycle between requests
    drain();

    begin_test("random_ops");
    for (int a = 0; a < DEPTH; a++) wr_full(a, rnd32());
    for (int k = 0; k < 1200; k++) begin
      if (rnd(100) < 8) random_inject();
      else random_req(DEPTH);
      if (rnd(4) == 0) idle(1 + rnd(3));
    end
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
