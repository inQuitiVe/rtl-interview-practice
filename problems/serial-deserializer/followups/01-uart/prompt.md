Now make it a real UART receiver, which runs on a clock much faster than the bit rate. Build `uart_rx` with this exact interface:

```systemverilog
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
```

- Each bit on `sig` now lasts `CLKS_PER_BIT` cycles of `clk`. `CLKS_PER_BIT` is at least 8, and `DATA_SZ` at least 2.
- `sig` comes from another chip and is not synchronous to `clk`: it may change at any time, so it must pass through a synchronizer before your logic uses it.
- The other chip has its own clock, so after the falling edge that starts a frame, each change of `sig` up to the end of the stop bit may come up to `CLKS_PER_BIT/8` cycles before or after its ideal time. The ideal times are whole bit times after that falling edge.
- The frame format is as before: a start bit (0), `DATA_SZ` data bits, least significant bit first, then a stop bit (1). The line idles at 1.
- A frame starts at a 1-to-0 change of the line while the receiver is idle. The receiver checks the start bit near its middle: if the line is back at 1 there, the 0 was a glitch. It is ignored (no `done`, no `err`) and the receiver goes back to waiting.
- Each data bit and the stop bit are sampled near the middle of their bit time.
- If the stop bit is 1, `done` pulses for one cycle with `out` holding the data. If it is 0, this is now a framing error, unlike before: `err` pulses for one cycle instead of `done`, and the receiver waits until the line is back at 1 before it looks for a new start bit.
- The pulse (`done` or `err`) comes no earlier than the middle of the stop bit and no later than its end: the rising edge that starts it is between (`DATA_SZ` + 1.5) × `CLKS_PER_BIT` and (`DATA_SZ` + 2) × `CLKS_PER_BIT` cycles after the falling edge that started the frame. So a few cycles of synchronizer delay are fine. At all other times `done` and `err` are 0, and `out` may hold any value while `done` is 0.
- Frames may come back to back: the start bit of the next frame may begin right where the stop bit ends.
- Reset is as before. After reset the receiver is idle, with `done` and `err` at 0.
