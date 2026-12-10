// Mutant (bank validation): the pointers wrap only on binary overflow, which is right only when
// CREDITS is a power of two; otherwise they run past the last entry.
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
  localparam int CW = $clog2(CREDITS + 1);

  logic [WIDTH-1:0]           mem [CREDITS];
  logic [$clog2(CREDITS)-1:0] wptr, rptr;  // BUG: no explicit wrap after entry CREDITS - 1
  logic [CW-1:0]              count;
  logic                       pop;

  assign out_valid = (count != '0);
  assign out_data  = mem[rptr];
  assign pop       = out_valid && out_ready;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      wptr       <= '0;
      rptr       <= '0;
      count      <= '0;
      credit_out <= 1'b0;
    end else begin
      if (in_valid) wptr <= wptr + 1'b1;
      if (pop)      rptr <= rptr + 1'b1;
      count      <= count + CW'(in_valid) - CW'(pop);
      credit_out <= pop;
    end
  end

  always_ff @(posedge clk) begin
    if (in_valid) mem[wptr] <= in_data;
  end
endmodule
