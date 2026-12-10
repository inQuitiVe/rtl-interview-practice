// Mutant (bank validation): no one-slot delay (left-justified timing). The frame takes its sample at the
// start of slot 0, so each channel's MSB goes out in the same slot as the ws change.
module i2s_tx #(
  parameter int WIDTH    = 16,
  parameter int BCLK_DIV = 2
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             in_valid,
  output logic             in_ready,
  input  logic [WIDTH-1:0] in_left,
  input  logic [WIDTH-1:0] in_right,
  output logic             bclk,
  output logic             ws,
  output logic             sd
);
  localparam int DW = (BCLK_DIV > 1) ? $clog2(BCLK_DIV) : 1;
  localparam int PW = $clog2(2 * WIDTH);

  logic [DW-1:0]      div;       // clk cycles already spent in the current bclk phase
  logic [PW-1:0]      pos;       // slot number within the frame
  logic [2*WIDTH-2:0] rest;      // frame bits still to send after sd, the next one on top
  logic               full;      // a sample is waiting
  logic [WIDTH-1:0]   wait_l, wait_r;

  logic               phase_end; // this edge ends a bclk phase
  logic               fall;      // this edge makes bclk fall: a new slot starts
  logic               take;      // this edge starts slot 0: the frame takes its sample
  logic [PW-1:0]      pos_next;

  assign phase_end = (div == DW'(BCLK_DIV - 1));
  assign fall      = phase_end && bclk;
  assign pos_next  = (pos == PW'(2 * WIDTH - 1)) ? '0 : pos + 1'b1;
  assign take      = fall && (pos_next == '0);
  assign in_ready  = !full;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      div  <= '0;
      bclk <= 1'b0;
    end else if (phase_end) begin
      div  <= '0;
      bclk <= ~bclk;
    end else begin
      div <= div + 1'b1;
    end
  end

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      pos  <= '0;
      ws   <= 1'b0;
      sd   <= 1'b0;
      rest <= '0;
    end else if (fall) begin
      pos <= pos_next;
      ws  <= (pos_next >= PW'(WIDTH));
      if (take) {sd, rest} <= full ? {wait_l, wait_r} : '0;
      else      {sd, rest} <= {rest, 1'b0};
    end
  end

  // The place is filled by a transfer only while it is empty, and emptied only by a take while it is
  // full, so the two never happen at the same edge.
  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n)    full <= 1'b0;
    else if (full) full <= !take;
    else           full <= in_valid;
  end

  // The waiting sample needs no reset: it is only read while full is 1.
  always_ff @(posedge clk) begin
    if (in_valid && !full) begin
      wait_l <= in_left;
      wait_r <= in_right;
    end
  end
endmodule
