// Mutant (bank validation): the fairness bit is updated whenever an input is chosen, not when its word
// is taken, and there is no separate hold. During a stall with both inputs valid the choice flips
// every cycle, so the waiting word is replaced.
module stream_arb2 #(
  parameter int WIDTH = 8
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             in0_valid,
  output logic             in0_ready,
  input  logic [WIDTH-1:0] in0_data,
  input  logic             in1_valid,
  output logic             in1_ready,
  input  logic [WIDTH-1:0] in1_data,
  output logic             out_valid,
  input  logic             out_ready,
  output logic [WIDTH-1:0] out_data
);
  logic sel;   // input chosen in this cycle
  logic last;  // the input chosen in the previous cycle

  always_comb begin
    if (in0_valid && in1_valid) sel = ~last;
    else                        sel = in1_valid;
  end

  assign out_valid = in0_valid || in1_valid;
  assign out_data  = sel ? in1_data : in0_data;
  assign in0_ready = out_ready && !sel;
  assign in1_ready = out_ready && sel;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n)         last <= 1'b1;
    else if (out_valid) last <= sel;
  end
endmodule
