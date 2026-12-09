// Mutant (bank validation): after the stop bit the receiver spends one cycle in a separate DONE state
// that ignores sig, so a start bit sampled right after the stop bit is missed.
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

  typedef enum logic [1:0] {IDLE, DATA, STOP, DONE} state_t;

  state_t        state;
  logic [CW-1:0] cnt;

  assign done = (state == DONE);

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      state <= IDLE;
      cnt   <= '0;
    end else begin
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
          if (sig) state <= DONE;
        end
        default: state <= IDLE;  // DONE always goes back to IDLE
      endcase
    end
  end

  always_ff @(posedge clk) begin
    if (state == DATA) out <= {sig, out[DATA_SZ-1:1]};
  end
endmodule
