// Reference solution (bank validation only; never shown to the user).
// Gray-coded pointers cross each domain through two flip-flops; full and empty are
// registered in their own domains and may be pessimistic, never optimistic.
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
  localparam int          AW        = $clog2(DEPTH);
  localparam logic [AW:0] FULL_MASK = (AW + 1)'(3) << (AW - 1);  // the top two Gray bits differ when full

  logic [WIDTH-1:0] mem [DEPTH];

  logic [AW:0] wbin, wgray, wbin_next, wgray_next, rgray_w1, rgray_w2;
  logic [AW:0] rbin, rgray, rbin_next, rgray_next, wgray_r1, wgray_r2;
  logic        do_wr, do_rd;

  // Write domain
  assign do_wr      = wr_en && !full;
  assign wbin_next  = wbin + (AW + 1)'(do_wr);
  assign wgray_next = (wbin_next >> 1) ^ wbin_next;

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
      full     <= (wgray_next == (rgray_w2 ^ FULL_MASK));
    end
  end

  always_ff @(posedge wclk) begin
    if (do_wr) mem[wbin[AW-1:0]] <= wr_data;
  end

  // Read domain
  assign do_rd      = rd_en && !empty;
  assign rbin_next  = rbin + (AW + 1)'(do_rd);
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
