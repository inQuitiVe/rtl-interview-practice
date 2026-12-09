# Serial Frame Deserializer

Design a receiver that collects frames from a one-bit serial line and presents the data bits of each frame in parallel, with this exact interface:

```systemverilog
module des #(
  parameter int DATA_SZ = 8
) (
  input  logic               clk,
  input  logic               rst_n,
  input  logic               sig,
  output logic               done,
  output logic [DATA_SZ-1:0] out
);
```

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. After reset the receiver is waiting for a frame and `done = 0`.
- `DATA_SZ` is at least 2. The design must work for any such value, not only the default.
- `sig` is a serial line, sampled on each rising edge of `clk`, one bit per cycle. It idles at 1.
- A frame is one start bit (0), then `DATA_SZ` data bits, least significant bit first, then a stop bit (1).
- While waiting for a frame, the first 0 sampled is the start bit. The next `DATA_SZ` samples are the data bits, whatever their values.
- After the data bits, the receiver waits for the stop bit. If the line is 0, it keeps waiting, for any number of cycles, and keeps the data: the frame is not dropped. The first 1 sampled after the data bits is the stop bit.
- `done` is 1 for exactly one cycle: the cycle right after the rising edge that sampled the stop bit. In that cycle `out` holds the frame's data bits, with bit 0 the first data bit received. In every other cycle `done` is 0, and `out` may hold any value.
- Frames may come back to back: the start bit of the next frame can be sampled on the rising edge right after the stop bit.
