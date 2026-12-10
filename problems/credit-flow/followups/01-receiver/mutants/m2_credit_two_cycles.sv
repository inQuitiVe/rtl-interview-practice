// Mutant (bank validation): credit_out stays 1 for two cycles per word that leaves, so the sender
// gets two credits for each word and overflows the buffer.
module credit_rx #(
  parameter int WIDTH   = 8,
  parameter int CREDITS = 4
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             in_valid,
  input  logic [WIDTH-1:0] in_data,
  output logic             out_valid,
  input  logic             out_ready,
  output logic [WIDTH-1:0] out_data,
  output logic             credit_out
);
  localparam int AW = (CREDITS > 1) ? $clog2(CREDITS) : 1;
  localparam int CW = $clog2(CREDITS + 1);

  logic [WIDTH-1:0] mem [CREDITS];
  logic [AW-1:0]    wptr, rptr;
  logic [CW-1:0]    count;
  logic             pop, pop_d;

  function automatic logic [AW-1:0] next_ptr(logic [AW-1:0] p);
    return (p == AW'(CREDITS - 1)) ? '0 : p + 1'b1;
  endfunction

  assign out_valid = (count != '0);
  assign out_data  = mem[rptr];
  assign pop       = out_valid && out_ready;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      wptr       <= '0;
      rptr       <= '0;
      count      <= '0;
      pop_d      <= 1'b0;
      credit_out <= 1'b0;
    end else begin
      if (in_valid) wptr <= next_ptr(wptr);
      if (pop)      rptr <= next_ptr(rptr);
      count      <= count + CW'(in_valid) - CW'(pop);
      pop_d      <= pop;
      credit_out <= pop || pop_d;  // BUG: the pulse is stretched to two cycles
    end
  end

  always_ff @(posedge clk) begin
    if (in_valid) mem[wptr] <= in_data;
  end
endmodule
