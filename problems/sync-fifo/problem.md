# Synchronous FIFO

Design a single-clock FIFO with this exact interface:

```systemverilog
module sync_fifo #(
  parameter int WIDTH = 8,
  parameter int DEPTH = 16
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             wr_en,
  input  logic [WIDTH-1:0] wr_data,
  output logic             full,
  input  logic             rd_en,
  output logic [WIDTH-1:0] rd_data,
  output logic             empty
);
```

## Behavior

- `rst_n` is an active-low reset. Synchronous or asynchronous are both fine; it is held low for at least two clock cycles. After reset the FIFO is empty: `empty = 1`, `full = 0`.
- `DEPTH` is a power of two, at least 2. The design must work for any such value, not only the default.
- On each rising edge of `clk`:
  - A write is accepted when `wr_en = 1` and `full = 0`. A write while `full = 1` is ignored: the data is dropped and nothing changes.
  - A read is accepted when `rd_en = 1` and `empty = 0`. A read while `empty = 1` is ignored.
  - A read and a write in the same cycle are legal. Each one is accepted or ignored based on `full` and `empty` as they were before that edge.
- `rd_data` is valid in the cycle right after an accepted read, and holds the oldest entry in the FIFO at the time of that read.
- `full` and `empty` must describe the current contents in every cycle.
- Entries come out in the order they went in.
