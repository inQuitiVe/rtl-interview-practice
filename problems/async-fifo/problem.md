# Asynchronous FIFO

Design a FIFO whose writer and reader run on two unrelated clocks, with this exact interface:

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

## Behavior

- `wclk` and `rclk` are unrelated: neither frequency nor phase is known. `wr_en`, `wr_data` and `full` belong to the `wclk` domain; `rd_en`, `rd_data` and `empty` belong to the `rclk` domain.
- `wrst_n` and `rrst_n` are active-low resets for the write side and the read side. Each one is synchronous or asynchronous as you prefer; both are asserted together and each is held low for at least two cycles of its own clock. After reset the FIFO is empty: `empty = 1`, `full = 0`. Both resets may also be asserted together later, while the FIFO holds data; the FIFO is then empty again and the old entries are gone.
- `DEPTH` is a power of two, at least 2. The design must work for any such value, not only the default. The FIFO holds `DEPTH` entries.
- Write side: on a rising edge of `wclk`, a write is accepted when `wr_en = 1` and `full = 0`. A write while `full = 1` is ignored: the data is dropped and nothing changes. Starting from empty with no reads, the first `DEPTH` writes are all accepted, and `full` is high from the cycle after the `DEPTH`-th one.
- Read side: on a rising edge of `rclk`, a read is accepted when `rd_en = 1` and `empty = 0`. A read while `empty = 1` is ignored. `rd_data` is valid in the `rclk` cycle right after an accepted read, and holds the oldest entry in the FIFO at the time of that read.
- Entries come out in the order they went in.
- `full` and `empty` may be pessimistic: `full` may stay high for a few `wclk` cycles after a read frees space, and `empty` may stay high for a few `rclk` cycles after a write adds data, at most 10 cycles of the flag's own clock in each case. They must never be optimistic: no write may overwrite an entry that has not been read, and no read may return data that was never written.
