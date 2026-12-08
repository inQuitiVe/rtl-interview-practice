// Mutant (bank validation): the choice is registered. It is made at a rising edge from the valids
// seen then, so a word offered after an idle cycle, or by the other input, waits a cycle before
// out_valid rises: a bubble that the statement does not allow.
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
  logic gnt_valid;  // a choice is in effect for this cycle
  logic gnt;        // the input chosen at the last rising edge
  logic last;       // the input that completed the most recent transfer

  assign out_valid = gnt_valid && (gnt ? in1_valid : in0_valid);
  assign out_data  = gnt ? in1_data : in0_data;
  assign in0_ready = out_ready && gnt_valid && !gnt;
  assign in1_ready = out_ready && gnt_valid && gnt;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      gnt_valid <= 1'b0;
      gnt       <= 1'b0;
      last      <= 1'b1;
    end else if (!(out_valid && !out_ready)) begin
      // Nothing waiting: record a completed transfer and choose for the next cycle.
      if (out_valid) last <= gnt;
      gnt_valid <= in0_valid || in1_valid;
      if (in0_valid && in1_valid) gnt <= out_valid ? ~gnt : ~last;
      else                        gnt <= in1_valid;
    end
  end
endmodule
