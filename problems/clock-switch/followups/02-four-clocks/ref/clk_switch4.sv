// Reference solution (bank validation only; never shown to the user).
// The two-clock design with one side per clock: side i asks to turn on when sel picks it and every
// other enable is off, brings that request in through a rising-edge flip-flop of clk[i], and turns
// its enable on or off on the falling edge of clk[i]. sel holds still during a switch, so at most
// one side ever asks, and it waits until the old side is off.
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
      else        s <= (sel == 2'(i)) && ((en & ~(4'b0001 << i)) == 4'b0000);
    end

    always_ff @(negedge clk[i] or negedge rst_n) begin
      if (!rst_n) e <= 1'b0;
      else        e <= s;
    end

    assign en[i] = e;
  end

  assign clk_out = |(clk & en);
endmodule
