// Reference solution (bank validation only; never shown to the user).
// A transfer is 2*WIDTH + 1 phases of CLK_DIV cycles each: phase 0 is the lead-in, odd phases have
// sclk high and even phases from 2 on have sclk low (the last one is the tail). One counter times
// the cycles of a phase and one counts the phases, so the sclk edges, the bit count and the end of
// the frame all come from the same count. miso is sampled at the clk edge that raises sclk; mosi
// moves at the clk edge that lowers it.
module spi_master #(
  parameter int WIDTH   = 8,
  parameter int CLK_DIV = 2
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

  assign phase_end  = (cyc_cnt == CW'(CLK_DIV - 1));
  assign next_phase = phase + 1'b1;
  assign cs_n       = ~busy;
  assign mosi       = tx_shift[WIDTH-1];

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      busy    <= 1'b0;
      done    <= 1'b0;
      sclk    <= 1'b0;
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
          sclk  <= next_phase[0];
        end
      end
    end
  end

  // The data registers need no reset: mosi and rx_data only matter during and after a transfer.
  always_ff @(posedge clk) begin
    if (!busy) begin
      if (start) tx_shift <= tx_data;
    end else if (phase_end && phase != PW'(LAST_PHASE)) begin
      if (next_phase[0]) rx_data <= {rx_data[WIDTH-2:0], miso};  // sclk rises: take the bit
      else if (next_phase != PW'(LAST_PHASE)) tx_shift <= tx_shift << 1;  // sclk falls: next bit
    end
  end
endmodule
