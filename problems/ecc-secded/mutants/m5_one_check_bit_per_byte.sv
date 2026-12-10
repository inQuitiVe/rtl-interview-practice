// Mutant (bank validation): the check-bit count comes from "one ECC bit per data byte" (72 = 64 + 8),
// which is right for 64 data bits only. Narrower words get too few check bits: some positions
// share a syndrome, and the codeword does not fill CODE_W.
module ecc_secded #(
  parameter int DATA_W = 32,
  parameter int CODE_W = 39
) (
  input  logic [DATA_W-1:0] enc_data,
  output logic [CODE_W-1:0] enc_code,
  input  logic [CODE_W-1:0] dec_code,
  output logic [DATA_W-1:0] dec_data,
  output logic              dec_corrected,
  output logic              dec_uncorrectable
);
  // Smallest R with 2**R >= DATA_W + R + 1: every position, and "no error", needs its own syndrome.
  function automatic int check_bits(int dw);
    return dw / 8 - 1;  // plus the overall parity bit: one extra bit per byte
  endfunction

  localparam int R = check_bits(DATA_W);
  localparam int N = DATA_W + R;
  localparam int RS = (R > 0) ? R : 1;  // syndrome width (8-bit words get R = 0)

  function automatic bit is_check_pos(int p);
    for (int j = 0; j < R; j++) if (p == (1 << j)) return 1'b1;
    return 1'b0;
  endfunction

  // Data bits into the non-check positions of h[N:1], in order; check positions are left 0.
  function automatic logic [N:1] scatter(logic [DATA_W-1:0] d);
    logic [N:1] h;
    int k;
    h = '0;
    k = 0;
    for (int p = 1; p <= N; p++) begin
      if (!is_check_pos(p)) begin
        h[p] = d[k];
        k++;
      end
    end
    return h;
  endfunction

  function automatic logic [DATA_W-1:0] gather(logic [N:1] h);
    logic [DATA_W-1:0] d;
    int k;
    d = '0;
    k = 0;
    for (int p = 1; p <= N; p++) begin
      if (!is_check_pos(p)) begin
        d[k] = h[p];
        k++;
      end
    end
    return d;
  endfunction

  // Syndrome bit j is the parity of every position whose number has bit j set.
  function automatic logic [RS-1:0] syndrome(logic [N:1] h);
    logic [RS-1:0] s;
    s = '0;
    for (int p = 1; p <= N; p++) begin
      for (int j = 0; j < R; j++) begin
        if (p[j]) s[j] = s[j] ^ h[p];
      end
    end
    return s;
  endfunction

  // Encoder: choose each check bit so that the syndrome of the stored positions is 0.
  logic [N:1]   enc_h;
  logic [RS-1:0] enc_s;

  always_comb begin
    enc_h = scatter(enc_data);
    enc_s = syndrome(enc_h);
    for (int j = 0; j < R; j++) enc_h[1 << j] = enc_s[j];
    enc_code = CODE_W'({^enc_h, enc_h});
  end

  // Decoder: odd overall parity means one flip (the syndrome names it; 0 means the parity bit
  // itself). Even parity with a non-zero syndrome means two flips. A syndrome beyond N cannot come
  // from one flip, so it is reported as uncorrectable too.
  logic [N:1]   dec_h;
  logic [RS-1:0] dec_s;
  logic         dec_odd;

  always_comb begin
    dec_h             = dec_code[N-1:0];
    dec_s             = syndrome(dec_h);
    dec_odd           = ^dec_code[N:0];
    dec_corrected     = dec_odd && (int'(dec_s) <= N);
    dec_uncorrectable = (!dec_odd && dec_s != '0) || (dec_odd && int'(dec_s) > N);
    for (int p = 1; p <= N; p++) begin
      if (dec_corrected && int'(dec_s) == p) dec_h[p] = ~dec_h[p];
    end
    dec_data = gather(dec_h);
  end
endmodule
