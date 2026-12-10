// Mutant (bank validation): the per-byte hits are right, but rd_data is the whole word of the
// youngest write to rd_addr, whatever bytes that write enabled.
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
  logic [PW-1:0]     head_q;  // oldest held write
  logic [PW-1:0]     tail_q;  // next free slot

  function automatic logic [PW-1:0] next_ptr(logic [PW-1:0] p);
    return (p == PW'(DEPTH - 1)) ? '0 : p + 1'b1;
  endfunction

  logic push, pop;

  assign in_ready  = !valid_q[tail_q];
  assign mem_valid = valid_q[head_q];
  assign mem_addr  = addr_q[head_q];
  assign mem_data  = data_q[head_q];
  assign mem_be    = be_q[head_q];

  assign push = in_valid && in_ready;
  assign pop  = mem_valid && mem_ready;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      valid_q <= '0;
      head_q  <= '0;
      tail_q  <= '0;
    end else begin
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

  always_ff @(posedge clk) begin
    if (push) begin
      addr_q[tail_q] <= in_addr;
      data_q[tail_q] <= in_data;
      be_q[tail_q]   <= in_be;
    end
  end

  // Lookup: oldest to youngest; the hit bits collect every enabled byte, the data is the
  // youngest matching write's whole word.
  always_comb begin
    rd_hit  = '0;
    rd_data = '0;
    for (int k = 0; k < DEPTH; k++) begin
      int s;
      s = int'(head_q) + k;
      if (s >= DEPTH) s = s - DEPTH;
      if (valid_q[s] && addr_q[s] == rd_addr) begin
        rd_hit  = rd_hit | be_q[s];
        rd_data = data_q[s];
      end
    end
  end
endmodule
