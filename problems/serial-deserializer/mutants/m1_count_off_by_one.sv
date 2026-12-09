// Mutant (bank validation): the bit counter is compared with DATA_SZ instead of DATA_SZ - 1,
// so DATA_SZ + 1 samples are taken as data bits and the stop bit is shifted in as data.
module des #(
  parameter int DATA_SZ = 8
) (
  input  logic               clk,
  input  logic               rst_n,
  input  logic               sig,
  output logic               done,
  output logic [DATA_SZ-1:0] out
);
  localparam int CW = $clog2(DATA_SZ + 1);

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
          if (cnt == CW'(DATA_SZ)) state <= STOP;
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
    if (state == DATA) out <= {sig, out[DATA_SZ-1:1]};
  end
endmodule
