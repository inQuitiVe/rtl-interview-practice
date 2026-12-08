// Mutant (bank validation): pointers have no extra lap bit, so full is declared when one more write would make the pointers equal; only DEPTH-1 entries are usable.
module async_fifo #(
  parameter int WIDTH = 8,
  parameter int DEPTH = 16
) (
  input  logic             wclk,
  input  logic             wrst_n,
  input  logic             wr_en,
  input  logic [WIDTH-1:0] wr_data,
  output logic             full,
  input  logic             rclk,
  input  logic             rrst_n,
  input  logic             rd_en,
  output logic [WIDTH-1:0] rd_data,
  output logic             empty
);
  localparam int AW = $clog2(DEPTH);

  logic [WIDTH-1:0] mem [DEPTH];

  logic [AW-1:0] wbin, wgray, wbin_next, wgray_next, rgray_w1, rgray_w2, wbin_p1;
  logic [AW-1:0] rbin, rgray, rbin_next, rgray_next, wgray_r1, wgray_r2;
  logic        do_wr, do_rd;

  // Write domain
  assign do_wr      = wr_en && !full;
  assign wbin_next  = wbin + AW'(do_wr);
  assign wgray_next = (wbin_next >> 1) ^ wbin_next;
  assign wbin_p1    = wbin_next + 1'b1;

  always_ff @(posedge wclk or negedge wrst_n) begin
    if (!wrst_n) begin
      wbin     <= '0;
      wgray    <= '0;
      rgray_w1 <= '0;
      rgray_w2 <= '0;
      full     <= 1'b0;
    end else begin
      wbin     <= wbin_next;
      wgray    <= wgray_next;
      rgray_w1 <= rgray;
      rgray_w2 <= rgray_w1;
      full     <= (((wbin_p1 >> 1) ^ wbin_p1) == rgray_w2);  // BUG: no lap bit, so full is declared one entry early
    end
  end

  always_ff @(posedge wclk) begin
    if (do_wr) mem[wbin[AW-1:0]] <= wr_data;
  end

  // Read domain
  assign do_rd      = rd_en && !empty;
  assign rbin_next  = rbin + AW'(do_rd);
  assign rgray_next = (rbin_next >> 1) ^ rbin_next;

  always_ff @(posedge rclk or negedge rrst_n) begin
    if (!rrst_n) begin
      rbin     <= '0;
      rgray    <= '0;
      wgray_r1 <= '0;
      wgray_r2 <= '0;
      empty    <= 1'b1;
      rd_data  <= '0;
    end else begin
      rbin     <= rbin_next;
      rgray    <= rgray_next;
      wgray_r1 <= wgray;
      wgray_r2 <= wgray_r1;
      empty    <= (rgray_next == wgray_r2);
      if (do_rd) rd_data <= mem[rbin[AW-1:0]];
    end
  end
endmodule
