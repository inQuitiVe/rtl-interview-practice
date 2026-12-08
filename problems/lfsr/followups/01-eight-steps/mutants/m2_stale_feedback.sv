// Mutant (bank validation): every step reuses the feedback bit of the starting state.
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
    for (int i = 0; i < 8; i++) nxt = {nxt[6:0], state[7] ^ state[5] ^ state[4] ^ state[3]};
  end

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n)    state <= 8'h01;
    else if (load) state <= (seed == 8'h00) ? 8'h01 : seed;
    else if (en)   state <= nxt;
  end
endmodule
