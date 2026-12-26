// Hidden testbench for ecc_secded.
// The same four tests run on one instance per width pair (DATA_W/CODE_W = 8/13, 16/22, 32/39 and
// 64/72); each test name ends in its data width (_w8 ... _w64). The tb never assumes a codeword
// layout: it encodes data with the DUT, flips codeword bits by index, and decodes the result with
// the DUT. While a codeword is decoded, enc_data already holds unrelated data, so the decoder must
// not depend on it. The module has no clock, so cycle= in a FAIL line is the vector number within
// that width; vector n of every width starts at time 10*n in the wave.

module ecc_tb_unit #(
  parameter int          DW   = 32,
  parameter int          CW   = 39,
  parameter logic [31:0] SEED = 32'h1
);
  logic [DW-1:0] enc_data = '0;
  logic [CW-1:0] enc_code;
  logic [CW-1:0] dec_code = '0;
  logic [DW-1:0] dec_data;
  logic          dec_corrected;
  logic          dec_uncorrectable;
  bit            done = 1'b0;
  int            vec = 0;

  ecc_secded #(.DATA_W(DW), .CODE_W(CW)) dut (
    .enc_data(enc_data), .enc_code(enc_code),
    .dec_code(dec_code), .dec_data(dec_data),
    .dec_corrected(dec_corrected), .dec_uncorrectable(dec_uncorrectable)
  );

  string       cur;
  string       order [$];
  string       first_fail [string];
  logic [31:0] rng = SEED;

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
    if (!first_fail.exists(cur)) first_fail[cur] = $sformatf("cycle=%0d expected=%s got=%s", vec, expected, got);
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

  function automatic logic [DW-1:0] rnd_data();
    logic [63:0] t;
    t = {rnd32(), rnd32()};
    return t[DW-1:0];
  endfunction

  // Data words used by the sweeps: 0 = all zeros, 1 = all ones, 2 = alternating, others random.
  function automatic logic [DW-1:0] word(int k);
    case (k)
      0:       return '0;
      1:       return '1;
      2:       return {(DW / 2){2'b01}};
      default: return rnd_data();
    endcase
  endfunction

  // One vector: encode d, flip codeword bits a and b (-1 = no flip), decode and check.
  task automatic vector(logic [DW-1:0] d, int a, int b);
    logic [CW-1:0] c;
    logic [CW-1:0] m;
    int            nflip;
    string         where;
    enc_data = d;
    #2;
    c     = enc_code;
    m     = '0;
    nflip = 0;
    where = "none";
    if (a >= 0) begin
      m[a] = 1'b1;
      nflip++;
      where = $sformatf("%0d", a);
    end
    if (b >= 0) begin
      m[b] = 1'b1;
      nflip++;
      where = $sformatf("%s+%0d", where, b);
    end
    #2;
    enc_data = rnd_data();
    dec_code = c ^ m;
    #2;
    if (nflip < 2) begin
      if (dec_data !== d || dec_corrected !== (nflip == 1) || dec_uncorrectable !== 1'b0)
        flag($sformatf("flipped=%s:data=%h,corrected=%0d,uncorrectable=0", where, d, nflip),
             $sformatf("data=%h,corrected=%b,uncorrectable=%b", dec_data, dec_corrected, dec_uncorrectable));
    end else begin
      if (dec_corrected !== 1'b0 || dec_uncorrectable !== 1'b1)
        flag($sformatf("flipped=%s:corrected=0,uncorrectable=1", where),
             $sformatf("corrected=%b,uncorrectable=%b", dec_corrected, dec_uncorrectable));
    end
    #4;
    vec++;
  endtask

  task automatic begin_test(string name);
    cur = $sformatf("%s_w%0d", name, DW);
    order.push_back(cur);
  endtask

  initial begin
    begin_test("no_error");
    for (int k = 0; k < 3; k++) vector(word(k), -1, -1);
    vector({(DW / 2){2'b10}}, -1, -1);
    for (int i = 0; i < DW; i++) vector(DW'(1) << i, -1, -1);
    for (int k = 0; k < 64; k++) vector(rnd_data(), -1, -1);

    begin_test("single_error_every_position");
    for (int k = 0; k < 7; k++) begin
      logic [DW-1:0] d;
      d = word(k);
      for (int i = 0; i < CW; i++) vector(d, i, -1);
    end

    begin_test("double_error");
    if (DW <= 16) begin
      // every pair of positions
      for (int k = 0; k < 3; k++) begin
        logic [DW-1:0] d;
        d = word(k == 2 ? 3 : k);
        for (int i = 0; i < CW; i++)
          for (int j = i + 1; j < CW; j++) vector(d, i, j);
      end
    end else begin
      for (int k = 0; k < 2000; k++) begin
        int a, b;
        a = rnd(CW);
        b = rnd(CW - 1);
        if (b >= a) b++;
        vector(rnd_data(), a, b);
      end
    end

    begin_test("random_mix");
    for (int k = 0; k < 600; k++) begin
      int n, a, b;
      n = rnd(3);
      a = (n >= 1) ? rnd(CW) : -1;
      b = -1;
      if (n == 2) begin
        b = rnd(CW - 1);
        if (b >= a) b++;
      end
      vector(rnd_data(), a, b);
    end

    done = 1'b1;
  end
endmodule

module tb;
  ecc_tb_unit #(.DW(8),  .CW(13), .SEED(32'h1357_9bdf)) u8 ();
  ecc_tb_unit #(.DW(16), .CW(22), .SEED(32'h2468_ace1)) u16 ();
  ecc_tb_unit #(.DW(32), .CW(39), .SEED(32'h0bad_cafe)) u32 ();
  ecc_tb_unit #(.DW(64), .CW(72), .SEED(32'h5eed_f00d)) u64 ();

  task automatic report(string n, string m);
    if (m == "") $display("TEST %s PASS", n);
    else         $display("TEST %s FAIL %s", n, m);
  endtask

  initial begin
    $dumpfile("wave.vcd");
    $dumpvars;
    while (!(u8.done && u16.done && u32.done && u64.done)) #10;
    for (int t = 0; t < u8.n_tests(); t++) begin
      report(u8.test_name(t), u8.failmsg(u8.test_name(t)));
      report(u16.test_name(t), u16.failmsg(u16.test_name(t)));
      report(u32.test_name(t), u32.failmsg(u32.test_name(t)));
      report(u64.test_name(t), u64.failmsg(u64.test_name(t)));
    end
    $display("DONE");
    $finish;
  end
endmodule
