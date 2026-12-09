// Reference solution (bank validation only; never shown to the user).
// sig passes through a two-flip-flop synchronizer. Every sample is timed from the falling edge of the
// start bit: half a bit to the middle of the start bit, then one full bit to the middle of each later
// bit. The synchronizer delays the edge and the samples alike, so the samples stay in the middle.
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

  localparam logic [CW-1:0] HALF = CW'(CLKS_PER_BIT / 2 - 1);  // last count before the middle of the start bit
  localparam logic [CW-1:0] FULL = CW'(CLKS_PER_BIT - 1);      // last count before the middle of a later bit

  typedef enum logic [2:0] {IDLE, START, DATA, STOP, WAIT_HIGH} state_t;

  logic          sync1, rx;  // synchronizer: sig -> sync1 -> rx
  state_t        state;
  logic [CW-1:0] cnt;        // cycles since the last sample point
  logic [BW-1:0] nbit;       // data bits taken so far
  logic          take_bit;   // this edge samples a data bit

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
          cnt <= '0;
          if (!rx) state <= START;  // the line has fallen: a start bit or a glitch
        end
        START: begin
          if (cnt == HALF) begin
            cnt   <= '0;
            nbit  <= '0;
            state <= rx ? IDLE : DATA;  // back at 1 in the middle: it was a glitch
          end else begin
            cnt <= cnt + 1'b1;
          end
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
              err   <= 1'b1;       // framing error
              state <= WAIT_HIGH;  // a new start bit needs the line to go back to 1 first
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

  // The data register needs no reset: out is only meaningful while done is 1.
  always_ff @(posedge clk) begin
    if (take_bit) out <= {rx, out[DATA_SZ-1:1]};
  end
endmodule
