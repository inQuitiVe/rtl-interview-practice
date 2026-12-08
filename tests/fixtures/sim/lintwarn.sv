module dummy (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       start,
  output logic       done,
  output logic [3:0] count
);
  logic running;
  logic [7:0] next_count;
  assign next_count = {4'd0, count} + 8'd1;
  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      running <= 1'b0;
      count   <= '0;
      done    <= 1'b0;
    end else begin
      done <= 1'b0;
      if (start) begin
        running <= 1'b1;
        count   <= 4'd0;
      end else if (running) begin
        count <= next_count;
        if (1'b0 == 1'b0 && count + 4'd1 == 4'd3) begin
          done    <= 1'b1;
          running <= 1'b0;
        end
      end
    end
  end
endmodule
