// Mutant (bank validation): both readies follow out_ready, so when both inputs are valid the input
// that was not chosen also sees its word taken, and that word is lost.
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
  logic sel;       // input chosen in this cycle
  logic waiting;   // the last rising edge offered a word that was not taken
  logic wait_sel;  // the input whose word is waiting
  logic last;      // the input that completed the most recent transfer

  always_comb begin
    if (waiting)                     sel = wait_sel;
    else if (in0_valid && in1_valid) sel = ~last;
    else                             sel = in1_valid;
  end

  assign out_valid = in0_valid || in1_valid;
  assign out_data  = sel ? in1_data : in0_data;
  assign in0_ready = out_ready;
  assign in1_ready = out_ready;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      waiting  <= 1'b0;
      wait_sel <= 1'b0;
      last     <= 1'b1;
    end else begin
      waiting  <= out_valid && !out_ready;
      wait_sel <= sel;
      if (out_valid && out_ready) last <= sel;
    end
  end
endmodule
