// Mutant (bank validation): a write to the same address as the youngest held write is merged
// into that entry (its enabled bytes overwrite, the enables are ORed) instead of taking a slot of
// its own, so memory sees fewer writes than were accepted.
module write_buffer_be #(
  parameter int DEPTH  = 4,
  parameter int ADDR_W = 8,
  parameter int DATA_W = 32
) (
  input  logic                clk,
  input  logic                rst_n,
  // writes from the core
  input  logic                in_valid,
  output logic                in_ready,
  input  logic [ADDR_W-1:0]   in_addr,
  input  logic [DATA_W-1:0]   in_data,
  input  logic [DATA_W/8-1:0] in_be,
  // writes to memory
  output logic                mem_valid,
  input  logic                mem_ready,
  output logic [ADDR_W-1:0]   mem_addr,
  output logic [DATA_W-1:0]   mem_data,
  output logic [DATA_W/8-1:0] mem_be,
  // read lookup
  input  logic [ADDR_W-1:0]   rd_addr,
  output logic [DATA_W/8-1:0] rd_hit,
  output logic [DATA_W-1:0]   rd_data
);
  localparam int PW = $clog2(DEPTH);
  localparam int NB = DATA_W / 8;

  logic [ADDR_W-1:0] addr_q [DEPTH];
  logic [DATA_W-1:0] data_q [DEPTH];
  logic [NB-1:0]     be_q   [DEPTH];
  logic [DEPTH-1:0]  valid_q;
  logic [PW-1:0]     head_q;
  logic [PW-1:0]     tail_q;
  logic [PW-1:0]     last;    // youngest held write

  function automatic logic [PW-1:0] next_ptr(logic [PW-1:0] p);
    return (p == PW'(DEPTH - 1)) ? '0 : p + 1'b1;
  endfunction

  logic push, pop, merge;

  assign last      = (tail_q == '0) ? PW'(DEPTH - 1) : tail_q - 1'b1;
  assign in_ready  = !valid_q[tail_q];
  assign mem_valid = valid_q[head_q];
  assign mem_addr  = addr_q[head_q];
  assign mem_data  = data_q[head_q];
  assign mem_be    = be_q[head_q];

  assign push  = in_valid && in_ready;
  assign pop   = mem_valid && mem_ready;
  // Merge unless the youngest entry is the one leaving at this edge.
  assign merge = push && valid_q[last] && addr_q[last] == in_addr && !(pop && last == head_q);

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      valid_q <= '0;
      head_q  <= '0;
      tail_q  <= '0;
    end else begin
      if (push && !merge) begin
        valid_q[tail_q] <= 1'b1;
        tail_q          <= next_ptr(tail_q);
      end
      if (pop) begin
        valid_q[head_q] <= 1'b0;
        head_q          <= next_ptr(head_q);
      end
    end
  end

  always_ff @(posedge clk) begin
    if (merge) begin
      for (int b = 0; b < NB; b++)
        if (in_be[b]) data_q[last][8*b +: 8] <= in_data[8*b +: 8];
      be_q[last] <= be_q[last] | in_be;
    end else if (push) begin
      addr_q[tail_q] <= in_addr;
      data_q[tail_q] <= in_data;
      be_q[tail_q]   <= in_be;
    end
  end

  always_comb begin
    rd_hit  = '0;
    rd_data = '0;
    for (int k = 0; k < DEPTH; k++) begin
      int s;
      s = int'(head_q) + k;
      if (s >= DEPTH) s = s - DEPTH;
      if (valid_q[s] && addr_q[s] == rd_addr) begin
        for (int b = 0; b < NB; b++) begin
          if (be_q[s][b]) begin
            rd_hit[b]         = 1'b1;
            rd_data[8*b +: 8] = data_q[s][8*b +: 8];
          end
        end
      end
    end
  end
endmodule
