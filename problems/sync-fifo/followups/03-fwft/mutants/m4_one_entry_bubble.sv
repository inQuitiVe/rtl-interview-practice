// Mutant (bank validation): an output register holds the head and is refilled from storage that is
// read with a clock. A new word goes straight into the head register only when the FIFO is empty,
// not when its last entry is read at the same edge. So with one entry, a read and a write together
// leave the head register empty: the FIFO shows empty for a cycle while it holds the new word.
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
  logic [AW:0]      wptr, rptr;  // storage pointers
  logic             head_valid;
  logic [WIDTH-1:0] head;
  logic [AW:0]      mem_count;  // entries in the storage, not counting the head register
  logic             push, pop, mem_empty, refill, bypass;

  assign mem_count = wptr - rptr;
  assign mem_empty = (mem_count == '0);
  assign empty     = !head_valid;
  assign full      = (int'(mem_count) + int'(head_valid)) == DEPTH;
  assign rd_data   = head;
  assign push      = wr_en && !full;
  assign pop       = rd_en && head_valid;
  assign refill    = !head_valid || pop;  // the head register is free after this edge
  assign bypass    = push && !head_valid;  // BUG: misses the case where the last entry is read at this edge

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      wptr       <= '0;
      rptr       <= '0;
      head_valid <= 1'b0;
    end else begin
      if (refill) begin
        if (!mem_empty) begin
          rptr       <= rptr + 1'b1;
          head_valid <= 1'b1;
        end else begin
          head_valid <= bypass;
        end
      end
      if (push && !bypass) wptr <= wptr + 1'b1;
    end
  end

  always_ff @(posedge clk) begin
    if (refill && !mem_empty) head <= mem[rptr[AW-1:0]];
    else if (bypass)          head <= wr_data;
    if (push && !bypass) mem[wptr[AW-1:0]] <= wr_data;
  end
endmodule
