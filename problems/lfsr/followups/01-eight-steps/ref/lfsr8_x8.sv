// Reference solution (bank validation only; never shown to the user).
// The eight steps are unrolled into one block of XOR logic.
module lfsr8_x8 (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       en,
  input  logic       load,
  input  logic [7:0] seed,
  output logic [7:0] state
);
  logic [7:0] nxt;

  always_comb begin
    nxt = state;
    for (int i = 0; i < 8; i++) nxt = {nxt[6:0], nxt[7] ^ nxt[5] ^ nxt[4] ^ nxt[3]};
  end

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n)    state <= 8'h01;
    else if (load) state <= (seed == 8'h00) ? 8'h01 : seed;
    else if (en)   state <= nxt;
  end
endmodule
