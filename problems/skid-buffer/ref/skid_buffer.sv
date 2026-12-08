// Reference solution (bank validation only; never shown to the user).
// The output register holds the word being offered; the skid register catches the one word that
// can still arrive in the cycle the output stalls, because in_ready only reacts a cycle later.
module skid_buffer #(
  parameter int WIDTH = 8
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             in_valid,
  output logic             in_ready,
  input  logic [WIDTH-1:0] in_data,
  output logic             out_valid,
  input  logic             out_ready,
  output logic [WIDTH-1:0] out_data
);
  logic             skid_valid;
  logic [WIDTH-1:0] skid_data;

  assign in_ready = !skid_valid;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      out_valid  <= 1'b0;
      out_data   <= '0;
      skid_valid <= 1'b0;
      skid_data  <= '0;
    end else if (out_valid && !out_ready) begin
      // Output stalled: an accepted word goes to the skid register.
      if (in_valid && in_ready) begin
        skid_valid <= 1'b1;
        skid_data  <= in_data;
      end
    end else if (skid_valid) begin
      // Output free: the skid word goes first (in_ready is 0 this cycle).
      out_valid  <= 1'b1;
      out_data   <= skid_data;
      skid_valid <= 1'b0;
    end else begin
      out_valid <= in_valid;
      if (in_valid) out_data <= in_data;
    end
  end
endmodule
