// Mutant (bank validation): a plain mux cuts or merges pulses when sel changes mid-phase.
module clk_switch (
  input  logic clk0,
  input  logic clk1,
  input  logic rst_n,
  input  logic sel,
  output logic clk_out
);
  assign clk_out = sel ? clk1 : clk0;
endmodule
