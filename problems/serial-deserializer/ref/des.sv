// Reference solution (bank validation only; never shown to the user).
// Three states: wait for a start bit, shift in DATA_SZ data bits, wait for the stop bit.
// The data register shifts right with the new bit on top, so after DATA_SZ shifts the
// first data bit received sits in bit 0.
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
  logic [CW-1:0] cnt;  // data bits taken so far in this frame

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
          if (sig) begin  // a 0 here keeps the receiver waiting, with the data kept
            done  <= 1'b1;
            state <= IDLE;
          end
        end
        default: state <= IDLE;
      endcase
    end
  end

  // The data register needs no reset: out is only meaningful while done is 1.
  always_ff @(posedge clk) begin
    if (state == DATA) out <= {sig, out[DATA_SZ-1:1]};
  end
endmodule
