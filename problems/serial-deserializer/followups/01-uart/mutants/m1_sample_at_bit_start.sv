// Mutant (bank validation): there is no half-bit wait. From the falling edge the receiver counts one
// whole bit time per bit, so it samples every bit right at its start instead of its middle (the start
// bit is taken as checked by the falling edge itself).
module uart_rx #(
  parameter int DATA_SZ      = 8,
  parameter int CLKS_PER_BIT = 16
) (
  input  logic               clk,
  input  logic               rst_n,
  input  logic               sig,
  output logic               done,
  output logic [DATA_SZ-1:0] out,
  output logic               err
);
  localparam int CW = $clog2(CLKS_PER_BIT);
  localparam int BW = $clog2(DATA_SZ);

  localparam logic [CW-1:0] FULL = CW'(CLKS_PER_BIT - 1);

  typedef enum logic [1:0] {IDLE, DATA, STOP, WAIT_HIGH} state_t;

  logic          sync1, rx;
  state_t        state;
  logic [CW-1:0] cnt;
  logic [BW-1:0] nbit;
  logic          take_bit;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      sync1 <= 1'b1;
      rx    <= 1'b1;
    end else begin
      sync1 <= sig;
      rx    <= sync1;
    end
  end

  assign take_bit = (state == DATA) && (cnt == FULL);

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      state <= IDLE;
      cnt   <= '0;
      nbit  <= '0;
      done  <= 1'b0;
      err   <= 1'b0;
    end else begin
      done <= 1'b0;
      err  <= 1'b0;
      case (state)
        IDLE: begin
          cnt  <= '0;
          nbit <= '0;
          if (!rx) state <= DATA;
        end
        DATA: begin
          if (cnt == FULL) begin
            cnt  <= '0;
            nbit <= nbit + 1'b1;
            if (nbit == BW'(DATA_SZ - 1)) state <= STOP;
          end else begin
            cnt <= cnt + 1'b1;
          end
        end
        STOP: begin
          if (cnt == FULL) begin
            cnt <= '0;
            if (rx) begin
              done  <= 1'b1;
              state <= IDLE;
            end else begin
              err   <= 1'b1;
              state <= WAIT_HIGH;
            end
          end else begin
            cnt <= cnt + 1'b1;
          end
        end
        WAIT_HIGH: begin
          if (rx) state <= IDLE;
        end
        default: state <= IDLE;
      endcase
    end
  end

  always_ff @(posedge clk) begin
    if (take_bit) out <= {rx, out[DATA_SZ-1:1]};
  end
endmodule
