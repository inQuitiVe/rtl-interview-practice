// Mutant (bank validation): no side waits for the others to turn off, so clocks overlap.
module clk_switch4 (
  input  logic [3:0] clk,
  input  logic       rst_n,
  input  logic [1:0] sel,
  output logic       clk_out
);
  logic [3:0] en;

  for (genvar i = 0; i < 4; i++) begin : side
    logic s, e;

    always_ff @(posedge clk[i] or negedge rst_n) begin
      if (!rst_n) s <= 1'b0;
      else        s <= (sel == 2'(i));
    end

    always_ff @(negedge clk[i] or negedge rst_n) begin
      if (!rst_n) e <= 1'b0;
      else        e <= s;
    end

    assign en[i] = e;
  end

  assign clk_out = |(clk & en);
endmodule
