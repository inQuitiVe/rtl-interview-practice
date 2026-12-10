// Reference solution (bank validation only; never shown to the user).
// Extended Hamming code. The Hamming positions 1..N (N = DATA_W + R) are stored in code[N-1:0],
// position p in code[p-1]: check bit j sits at position 2**j and the data bits fill the other
// positions in order. The top bit, code[N], is the parity of all N positions, so a codeword has
// even parity overall. The syndrome is 0 for a codeword and equals p after one flip at position p.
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
    int r;
    r = 0;
    while ((1 << r) < dw + r + 1) r++;
    return r;
  endfunction

  localparam int R = check_bits(DATA_W);
  localparam int N = DATA_W + R;  // CODE_W must be N + 1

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
  function automatic logic [R-1:0] syndrome(logic [N:1] h);
    logic [R-1:0] s;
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
  logic [R-1:0] enc_s;

  always_comb begin
    enc_h = scatter(enc_data);
    enc_s = syndrome(enc_h);
    for (int j = 0; j < R; j++) enc_h[1 << j] = enc_s[j];
    enc_code = {^enc_h, enc_h};
  end

  // Decoder: odd overall parity means one flip (the syndrome names it; 0 means the parity bit
  // itself). Even parity with a non-zero syndrome means two flips. A syndrome beyond N cannot come
  // from one flip, so it is reported as uncorrectable too.
  logic [N:1]   dec_h;
  logic [R-1:0] dec_s;
  logic         dec_odd;

  always_comb begin
    dec_h             = dec_code[N-1:0];
    dec_s             = syndrome(dec_h);
    dec_odd           = ^dec_code;
    dec_corrected     = dec_odd && (int'(dec_s) <= N);
    dec_uncorrectable = (!dec_odd && dec_s != '0) || (dec_odd && int'(dec_s) > N);
    for (int p = 1; p <= N; p++) begin
      if (dec_corrected && int'(dec_s) == p) dec_h[p] = ~dec_h[p];
    end
    dec_data = gather(dec_h);
  end
endmodule
