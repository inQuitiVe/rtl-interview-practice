// Reference solution (bank validation only; never shown to the user).
module lfsr8 (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       en,
  input  logic       load,
  input  logic [7:0] seed,
  output logic [7:0] state
);
  logic fb;
  assign fb = state[7] ^ state[5] ^ state[4] ^ state[3];  // x^8 + x^6 + x^5 + x^4 + 1

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n)    state <= 8'h01;
    else if (load) state <= (seed == 8'h00) ? 8'h01 : seed;
    else if (en)   state <= {state[6:0], fb};
  end
endmodule
