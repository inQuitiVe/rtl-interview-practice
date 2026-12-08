The writer and the reader now run on two unrelated clocks. Starting from your synchronous FIFO, build `async_fifo` with this exact interface:

```systemverilog
module async_fifo #(
  parameter int WIDTH = 8,
  parameter int DEPTH = 16
) (
  input  logic             wclk,
  input  logic             wrst_n,
  input  logic             wr_en,
  input  logic [WIDTH-1:0] wr_data,
  output logic             full,
  input  logic             rclk,
  input  logic             rrst_n,
  input  logic             rd_en,
  output logic [WIDTH-1:0] rd_data,
  output logic             empty
);
```

- Write side: a write is accepted on a rising edge of `wclk` when `wr_en = 1` and `full = 0`. `full` belongs to the `wclk` domain.
- Read side: a read is accepted on a rising edge of `rclk` when `rd_en = 1` and `empty = 0`. `empty` belongs to the `rclk` domain. As before, `rd_data` is valid in the `rclk` cycle right after an accepted read.
- Both resets are asserted together at start-up. After reset the FIFO is empty: `empty = 1`, `full = 0`.
- `full` and `empty` may be pessimistic: `full` may stay high for a few `wclk` cycles after space frees up, and `empty` may stay high for a few `rclk` cycles after data arrives. They must never be optimistic: no write may overwrite unread data, and no read may return data that was never written.
- `DEPTH` is a power of two, at least 2.
