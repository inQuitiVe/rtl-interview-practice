Now support all four combinations of clock polarity and clock phase. Build `spi_master_modes` with this exact interface:

```systemverilog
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
```

- The ports mean the same as before. Reset, `start`, `busy`, `done`, back-to-back transfers and `rx_data` work exactly as before. `CPOL` and `CPHA` are fixed parameters.
- `CPOL` is the idle level of `sclk`: after reset and between transfers `cs_n = 1`, `sclk = CPOL`, `busy = 0` and `done = 0`. A pulse takes `sclk` to `!CPOL` and back. The edge at which `sclk` leaves `CPOL` is the pulse's leading edge, the edge at which it returns is its trailing edge.
- The frame timing is unchanged. From the cycle after the accepting edge E, `cs_n = 0` and `busy = 1`. `sclk` stays at `CPOL` for `CLK_DIV` cycles (the lead-in), then makes `WIDTH` pulses, each `CLK_DIV` cycles at `!CPOL` followed by `CLK_DIV` cycles at `CPOL`; the `CLK_DIV` cycles after the last pulse are the tail. In the cycle after the tail, `cs_n = 1`, `busy = 0` and `done = 1`.
- Bits still go most significant first. Counting pulses from 0, pulse k carries bit `WIDTH-1-k` on both `mosi` and `miso`, and the bit taken during pulse k goes to `rx_data[WIDTH-1-k]`.
- **`CPHA = 0`:** bits are sampled at the leading edge of each pulse and change at trailing edges, as in the main problem:
  - `mosi` is bit `WIDTH-1` from the cycle after E. It moves to the next bit in the cycle in which each of the first `WIDTH-1` pulses ends, and does not change at any other time up to the end of the last pulse. After the last pulse it may have any value.
  - The slave puts its bit `WIDTH-1` on `miso` when `cs_n` falls and moves to its next bit right after each trailing edge. Take the bit for pulse k at any rising edge of `clk` from the one at which pulse k starts up to the one at which it ends. After the last trailing edge, `miso` may have any value.
- **`CPHA = 1`:** bits change at the leading edge of each pulse and are sampled at its trailing edge:
  - `mosi` may have any value in the lead-in. It is bit `WIDTH-1` from the cycle in which pulse 0 starts and moves to the next bit in the cycle in which each later pulse starts. It does not change at any other time up to and including the cycle in which the last pulse ends, so it never changes in the cycle in which a pulse ends. After that it may have any value.
  - The slave does the same on `miso`: it puts its bit `WIDTH-1` there right after the leading edge of pulse 0, moves to its next bit right after each later leading edge, and keeps its bit 0 until `cs_n` rises. Before pulse 0 starts, `miso` may have any value. Take the bit for pulse k at any rising edge of `clk` from the one at which pulse k ends up to the one at which the next pulse starts (for the last pulse, up to the one at which the tail ends).
- In every mode, `mosi` and `miso` may have any value while `cs_n = 1`.
