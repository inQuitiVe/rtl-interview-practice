// Reference solution (bank validation only; never shown to the user).
// The same phase scheme as the main problem: 2*WIDTH + 1 phases of CLK_DIV cycles, phase 0 the
// lead-in, odd phases away from CPOL, even phases from 2 on at CPOL. Entering an odd phase is a
// leading edge, entering an even one a trailing edge. CPHA only chooses which of the two edges
// samples miso and which moves mosi.
module spi_master_modes #(
  parameter int WIDTH   = 8,
  parameter int CLK_DIV = 2,
  parameter bit CPOL    = 1'b0,
  parameter bit CPHA    = 1'b0
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             start,
  input  logic [WIDTH-1:0] tx_data,
  output logic             busy,
  output logic             done,
  output logic [WIDTH-1:0] rx_data,
  output logic             sclk,
  output logic             cs_n,
  output logic             mosi,
  input  logic             miso
);
  localparam int LAST_PHASE = 2 * WIDTH;
  localparam int CW = (CLK_DIV > 1) ? $clog2(CLK_DIV) : 1;
  localparam int PW = $clog2(LAST_PHASE + 1);

  logic [CW-1:0]    cyc_cnt;   // cycles already spent in the current phase
  logic [PW-1:0]    phase;
  logic [WIDTH-1:0] tx_shift;  // bit WIDTH-1 is on mosi
  logic             phase_end;
  logic [PW-1:0]    next_phase;
  logic             edge_now;  // sclk changes at this clk edge
  logic             leading;   // ... and it is a leading edge

  assign phase_end  = (cyc_cnt == CW'(CLK_DIV - 1));
  assign next_phase = phase + 1'b1;
  assign edge_now   = busy && phase_end && phase != PW'(LAST_PHASE);
  assign leading    = next_phase[0];
  assign cs_n       = ~busy;
  assign mosi       = tx_shift[WIDTH-1];

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      busy    <= 1'b0;
      done    <= 1'b0;
      sclk    <= CPOL;
      cyc_cnt <= '0;
      phase   <= '0;
    end else begin
      done <= 1'b0;
      if (!busy) begin
        if (start) begin
          busy    <= 1'b1;
          cyc_cnt <= '0;
          phase   <= '0;
        end
      end else if (!phase_end) begin
        cyc_cnt <= cyc_cnt + 1'b1;
      end else begin
        cyc_cnt <= '0;
        if (phase == PW'(LAST_PHASE)) begin  // end of the tail
          busy <= 1'b0;
          done <= 1'b1;
        end else begin
          phase <= next_phase;
          sclk  <= next_phase[0] ^ CPOL;
        end
      end
    end
  end

  // CPHA = 0: sample at leading edges, move mosi at the trailing edges of all pulses but the last.
  // CPHA = 1: move mosi at the leading edges of all pulses but the first, sample at trailing edges.
  always_ff @(posedge clk) begin
    if (!busy) begin
      if (start) tx_shift <= tx_data;
    end else if (edge_now) begin
      if (leading == !CPHA) rx_data <= {rx_data[WIDTH-2:0], miso};
      else if (CPHA ? next_phase != PW'(1) : next_phase != PW'(LAST_PHASE)) tx_shift <= tx_shift << 1;
    end
  end
endmodule
