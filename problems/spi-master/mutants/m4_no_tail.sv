// Mutant (bank validation): the transfer ends at the falling edge of the last pulse, so cs_n rises,
// busy falls and done pulses right after the last falling edge of sclk, without the CLK_DIV tail.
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
  localparam int LAST_PULSE_HIGH = 2 * WIDTH - 1;
  localparam int CW = (CLK_DIV > 1) ? $clog2(CLK_DIV) : 1;
  localparam int PW = $clog2(2 * WIDTH + 1);

  logic [CW-1:0]    cyc_cnt;
  logic [PW-1:0]    phase;
  logic [WIDTH-1:0] tx_shift;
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
        if (phase == PW'(LAST_PULSE_HIGH)) begin  // the last pulse falls: done at once
          busy <= 1'b0;
          done <= 1'b1;
          sclk <= 1'b0;
        end else begin
          phase <= next_phase;
          sclk  <= next_phase[0];
        end
      end
    end
  end

  always_ff @(posedge clk) begin
    if (!busy) begin
      if (start) tx_shift <= tx_data;
    end else if (phase_end && phase != PW'(LAST_PULSE_HIGH)) begin
      if (next_phase[0]) rx_data <= {rx_data[WIDTH-2:0], miso};
      else tx_shift <= tx_shift << 1;
    end
  end
endmodule
