// Reference solution (bank validation only; never shown to the user).
// The storage is an array of 39-bit codewords; a registered copy of the addressed word stands in
// for an SRAM's one-cycle read. A read or a partial write takes one extra cycle to decode (and, for
// a partial write, merge, re-encode and store); a full write is stored at the accepting edge.
// req_ready is 0 only in that extra cycle. The helper ecc_secded is the main problem's reference.
module ecc_ram #(
  parameter int DEPTH = 16,
  parameter int AW    = $clog2(DEPTH)
) (
  input  logic          clk,
  input  logic          rst_n,
  input  logic          req_valid,
  output logic          req_ready,
  input  logic          req_write,
  input  logic [AW-1:0] req_addr,
  input  logic [31:0]   req_wdata,
  input  logic [3:0]    req_wstrb,
  output logic          rd_valid,
  output logic [31:0]   rd_data,
  output logic          rd_corrected,
  output logic          rd_uncorrectable,
  output logic          wr_error,
  input  logic          inj_valid,
  input  logic [AW-1:0] inj_addr,
  input  logic [38:0]   inj_mask
);
  typedef enum logic [1:0] {IDLE, READ, MERGE} state_t;

  state_t        state;
  logic [38:0]   mem [DEPTH];
  logic [38:0]   word_q;    // the addressed word, read at the accepting edge
  logic [AW-1:0] addr_q;
  logic [31:0]   wdata_q;
  logic [3:0]    wstrb_q;

  logic [31:0] enc_data;
  logic [38:0] enc_code;
  logic [31:0] dec_data;
  logic        dec_corrected;
  logic        dec_uncorrectable;
  logic [31:0] merged;

  ecc_secded #(.DATA_W(32), .CODE_W(39)) ecc (
    .enc_data(enc_data), .enc_code(enc_code),
    .dec_code(word_q), .dec_data(dec_data),
    .dec_corrected(dec_corrected), .dec_uncorrectable(dec_uncorrectable)
  );

  logic accept;
  logic full_write;

  assign req_ready  = (state == IDLE);
  assign accept     = req_valid && req_ready;
  assign full_write = req_write && (req_wstrb == 4'b1111);

  // Bytes being written come from the request, the others from the corrected old data.
  always_comb begin
    for (int k = 0; k < 4; k++) merged[8*k +: 8] = wstrb_q[k] ? wdata_q[8*k +: 8] : dec_data[8*k +: 8];
  end

  assign enc_data = (state == MERGE) ? merged : req_wdata;

  // Storage: no reset. The tb never injects while a request is in progress.
  always_ff @(posedge clk) begin
    if (accept && full_write) mem[req_addr] <= enc_code;
    if (state == MERGE && !dec_uncorrectable) mem[addr_q] <= enc_code;
    if (inj_valid) mem[inj_addr] <= mem[inj_addr] ^ inj_mask;
    if (accept) begin
      word_q  <= mem[req_addr];
      addr_q  <= req_addr;
      wdata_q <= req_wdata;
      wstrb_q <= req_wstrb;
    end
    if (state == READ) begin
      rd_data          <= dec_data;
      rd_corrected     <= dec_corrected;
      rd_uncorrectable <= dec_uncorrectable;
    end
  end

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      state    <= IDLE;
      rd_valid <= 1'b0;
      wr_error <= 1'b0;
    end else begin
      rd_valid <= 1'b0;
      wr_error <= 1'b0;
      case (state)
        IDLE: begin
          if (accept && !full_write) state <= req_write ? MERGE : READ;
        end
        READ: begin
          rd_valid <= 1'b1;
          state    <= IDLE;
        end
        MERGE: begin
          wr_error <= dec_uncorrectable;  // an uncorrectable word is left as it is
          state    <= IDLE;
        end
        default: state <= IDLE;
      endcase
    end
  end
endmodule

// Helper: the SECDED encoder and decoder of the main problem.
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
