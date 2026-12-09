// Mutant (bank validation): the data register shifts left, so the first data bit received ends up
// in the top bit of out (MSB first) instead of bit 0.
module des #(
  parameter int DATA_SZ = 8
) (
  input  logic               clk,
  input  logic               rst_n,
  input  logic               sig,
  output logic               done,
  output logic [DATA_SZ-1:0] out
);
  localparam int CW = $clog2(DATA_SZ);

  typedef enum logic [1:0] {IDLE, DATA, STOP} state_t;

  state_t        state;
  logic [CW-1:0] cnt;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      state <= IDLE;
      cnt   <= '0;
      done  <= 1'b0;
    end else begin
      done <= 1'b0;
      case (state)
        IDLE: begin
          if (!sig) begin
            state <= DATA;
            cnt   <= '0;
          end
        end
        DATA: begin
          cnt <= cnt + 1'b1;
          if (cnt == CW'(DATA_SZ - 1)) state <= STOP;
        end
        STOP: begin
          if (sig) begin
            done  <= 1'b1;
            state <= IDLE;
          end
        end
        default: state <= IDLE;
      endcase
    end
  end

  always_ff @(posedge clk) begin
    if (state == DATA) out <= {out[DATA_SZ-2:0], sig};
  end
endmodule
