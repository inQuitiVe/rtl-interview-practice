// Reference solution (bank validation only; never shown to the user).
// The choice is combinational from the valids, so a valid word reaches the output in the same
// cycle. Two small pieces of state: whether a word was left waiting at the last edge (then the
// same input stays chosen), and which input completed the most recent transfer (for ties).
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
  logic last;      // the input that completed the most recent transfer (1 after reset, so input 0 wins first)

  always_comb begin
    if (waiting)                     sel = wait_sel;  // keep offering the waiting word
    else if (in0_valid && in1_valid) sel = ~last;     // tie: the input not served last
    else                             sel = in1_valid; // only one valid (or none): take it
  end

  assign out_valid = in0_valid || in1_valid;
  assign out_data  = sel ? in1_data : in0_data;
  assign in0_ready = out_ready && !sel;
  assign in1_ready = out_ready && sel;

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
