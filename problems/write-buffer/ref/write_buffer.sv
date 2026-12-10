// Reference solution (bank validation only; never shown to the user).
// A circular buffer with a valid bit per slot. head points at the oldest held write, tail at the
// next free slot. The buffer is full when the tail slot is still valid and empty when the head
// slot is not, so in_ready and mem_valid come from flip-flops only. The lookup walks the slots in
// age order, oldest first, and a later (younger) match overrides an earlier one.
module write_buffer #(
  parameter int DEPTH  = 4,
  parameter int ADDR_W = 8,
  parameter int DATA_W = 16
) (
  input  logic              clk,
  input  logic              rst_n,
  // writes from the core
  input  logic              in_valid,
  output logic              in_ready,
  input  logic [ADDR_W-1:0] in_addr,
  input  logic [DATA_W-1:0] in_data,
  // writes to memory
  output logic              mem_valid,
  input  logic              mem_ready,
  output logic [ADDR_W-1:0] mem_addr,
  output logic [DATA_W-1:0] mem_data,
  // read lookup
  input  logic [ADDR_W-1:0] rd_addr,
  output logic              rd_hit,
  output logic [DATA_W-1:0] rd_data
);
  localparam int PW = $clog2(DEPTH);

  logic [ADDR_W-1:0] addr_q [DEPTH];
  logic [DATA_W-1:0] data_q [DEPTH];
  logic [DEPTH-1:0]  valid_q;
  logic [PW-1:0]     head_q;  // oldest held write
  logic [PW-1:0]     tail_q;  // next free slot

  // Explicit wrap, so DEPTH need not be a power of two.
  function automatic logic [PW-1:0] next_ptr(logic [PW-1:0] p);
    return (p == PW'(DEPTH - 1)) ? '0 : p + 1'b1;
  endfunction

  logic push, pop;

  assign in_ready  = !valid_q[tail_q];
  assign mem_valid = valid_q[head_q];
  assign mem_addr  = addr_q[head_q];
  assign mem_data  = data_q[head_q];

  assign push = in_valid && in_ready;
  assign pop  = mem_valid && mem_ready;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      valid_q <= '0;
      head_q  <= '0;
      tail_q  <= '0;
    end else begin
      // push and pop never touch the same slot: head == tail only when empty or full.
      if (push) begin
        valid_q[tail_q] <= 1'b1;
        tail_q          <= next_ptr(tail_q);
      end
      if (pop) begin
        valid_q[head_q] <= 1'b0;
        head_q          <= next_ptr(head_q);
      end
    end
  end

  // Storage needs no reset: a slot means nothing while its valid bit is 0.
  always_ff @(posedge clk) begin
    if (push) begin
      addr_q[tail_q] <= in_addr;
      data_q[tail_q] <= in_data;
    end
  end

  // Lookup: visit the slots from the oldest to the youngest; the last match wins.
  always_comb begin
    rd_hit  = 1'b0;
    rd_data = '0;
    for (int k = 0; k < DEPTH; k++) begin
      int s;
      s = int'(head_q) + k;
      if (s >= DEPTH) s = s - DEPTH;
      if (valid_q[s] && addr_q[s] == rd_addr) begin
        rd_hit  = 1'b1;
        rd_data = data_q[s];
      end
    end
  end
endmodule
