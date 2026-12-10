// Mutant (bank validation): the head is read from the storage with a clock, one entry ahead, but a
// word written at the same edge is not forwarded. So after a write into an empty FIFO, empty drops
// one cycle before the word reaches rd_data, and the same happens when a read and a write meet at
// one entry.
module sync_fifo_fwft #(
  parameter int WIDTH = 8,
  parameter int DEPTH = 16
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             wr_en,
  input  logic [WIDTH-1:0] wr_data,
  output logic             full,
  input  logic             rd_en,
  output logic [WIDTH-1:0] rd_data,
  output logic             empty
);
  localparam int AW = $clog2(DEPTH);

  logic [WIDTH-1:0] mem [DEPTH];
  logic [AW:0]      wptr, rptr, rptr_next;  // one extra bit tells full from empty
  logic             do_wr, do_rd;

  assign do_wr     = wr_en && !full;
  assign do_rd     = rd_en && !empty;
  assign empty     = (wptr == rptr);
  assign full      = (wptr[AW] != rptr[AW]) && (wptr[AW-1:0] == rptr[AW-1:0]);
  assign rptr_next = rptr + (AW + 1)'(do_rd);

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      wptr <= '0;
      rptr <= '0;
    end else begin
      if (do_wr) wptr <= wptr + 1'b1;
      rptr <= rptr_next;
    end
  end

  always_ff @(posedge clk) begin
    if (do_wr) mem[wptr[AW-1:0]] <= wr_data;
    rd_data <= mem[rptr_next[AW-1:0]];  // BUG: reads the old contents when that entry is written at this edge
  end
endmodule
