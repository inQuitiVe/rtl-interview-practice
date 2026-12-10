# SPI Master

Design an SPI master that runs one full-duplex transfer of `WIDTH` bits each time it is started, with this exact interface:

```systemverilog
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
```

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. After reset the master is idle.
- `WIDTH` is at least 2 and `CLK_DIV` is at least 1. The design must work for any such values, not only the defaults.
- The master talks to one SPI slave in SPI mode 0 (CPOL = 0, CPHA = 0: `sclk` idles at 0, bits are sampled at rising edges of `sclk` and change after falling edges), most significant bit first, full duplex: it sends `tx_data` on `mosi` and, at the same time, receives `WIDTH` bits from `miso` into `rx_data`. The exact rules follow. Times are counted in cycles of `clk`, and "the cycle after an edge" is the cycle that begins at that rising edge of `clk`.
- **Idle** (after reset and between transfers): `cs_n = 1`, `sclk = 0`, `busy = 0` and `done = 0`. `mosi` may have any value while `cs_n = 1`.
- **Start:** a transfer starts at a rising edge of `clk` where `start = 1` and `busy = 0`. Call that edge E. `tx_data` is captured at E and may change afterwards. A `start` while `busy = 1` is ignored.
- **Frame**, counted from E:
  - From the cycle after E: `cs_n = 0`, `busy = 1`, `sclk = 0`, and `mosi` is bit `WIDTH-1` of the captured data.
  - `sclk` stays 0 for `CLK_DIV` cycles (the lead-in), then makes `WIDTH` pulses. Every pulse is high for exactly `CLK_DIV` cycles and is followed by exactly `CLK_DIV` low cycles. The low cycles after the last pulse are the tail.
  - Counting pulses from 0, pulse k carries bit `WIDTH-1-k`. `mosi` moves to the next bit in the cycle in which `sclk` falls at the end of each of the first `WIDTH-1` pulses, and does not change at any other time up to the end of the last pulse, so it never changes while `sclk = 1` or in the cycle in which `sclk` rises. After the last pulse, `mosi` may have any value.
  - In the cycle after the tail: `cs_n = 1`, `busy = 0` and `done = 1`. `done` is 1 in this one cycle only. So `cs_n` is 0 for exactly `CLK_DIV * (2*WIDTH + 1)` cycles. For example, with `WIDTH = 8` and `CLK_DIV = 2`: 2 lead-in cycles, then 8 pulses of 2 high and 2 low cycles each, so `cs_n` is 0 for 34 cycles and `done` is 1 in the 35th cycle after E.
  - `busy` is 0 in the `done` cycle, so a `start` there is accepted: transfers can run back to back, with `cs_n` at 1 for just that one cycle.
- **MISO:** the slave puts bit `WIDTH-1` of its word on `miso` when `cs_n` falls, and moves to its next bit right after each falling edge of `sclk`. So the bit for pulse k is stable during the high cycles of pulse k and in the cycle just before them. Take it from `miso` at any rising edge of `clk` in that window: from the edge at which `sclk` rises for pulse k up to the edge at which `sclk` falls again. Which edge is up to you. `miso` may have any value while `cs_n = 1` and after the last falling edge of `sclk`.
- **Result:** the bit taken during pulse k goes to `rx_data[WIDTH-1-k]`, so the first bit received is the most significant. From the `done` cycle up to the rising edge that accepts the next transfer, `rx_data` holds the received word. At other times `rx_data` may have any value.
