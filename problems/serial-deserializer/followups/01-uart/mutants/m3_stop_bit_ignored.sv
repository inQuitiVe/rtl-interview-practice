// Mutant (bank validation): the value of the stop bit is never looked at. done pulses at the middle of
// every stop bit, even a 0 one, and err is never raised.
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

  localparam logic [CW-1:0] HALF = CW'(CLKS_PER_BIT / 2 - 1);
  localparam logic [CW-1:0] FULL = CW'(CLKS_PER_BIT - 1);

  typedef enum logic [1:0] {IDLE, START, DATA, STOP} state_t;

  logic          sync1, rx;
  state_t        state;
  logic [CW-1:0] cnt;
  logic [BW-1:0] nbit;
  logic          take_bit;

  assign err = 1'b0;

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
    end else begin
      done <= 1'b0;
      case (state)
        IDLE: begin
          cnt <= '0;
          if (!rx) state <= START;
        end
        START: begin
          if (cnt == HALF) begin
            cnt   <= '0;
            nbit  <= '0;
            state <= rx ? IDLE : DATA;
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
            cnt   <= '0;
            done  <= 1'b1;
            state <= IDLE;
          end else begin
            cnt <= cnt + 1'b1;
          end
        end
        default: state <= IDLE;
      endcase
    end
  end

  always_ff @(posedge clk) begin
    if (take_bit) out <= {rx, out[DATA_SZ-1:1]};
  end
endmodule
