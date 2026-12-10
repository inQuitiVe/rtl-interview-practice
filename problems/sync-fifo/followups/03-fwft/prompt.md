Go back to the single-clock FIFO of the main problem. There, `rd_data` arrives in the cycle after a read. Now the oldest entry must already be on `rd_data` whenever the FIFO is not empty, and a read only removes it. This is called a first-word fall-through, or show-ahead, FIFO. Build `sync_fifo_fwft` with the same parameters and ports as `sync_fifo`:

```systemverilog
module sync_fifo_fwft #(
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

- In every cycle in which `empty = 0`, `rd_data` shows the oldest entry in the FIFO, with no read needed to fetch it. This lets the consumer look at a word before it decides to take it, which saves a cycle per word.
- A read is accepted on a rising edge when `rd_en = 1` and `empty = 0`. It removes the entry shown on `rd_data`, and from the next cycle `rd_data` shows the entry after it, or `empty = 1` if there is none.
- A word written into an empty FIFO at a rising edge shows on `rd_data`, with `empty = 0`, in the cycle right after that edge. In the cycle of the write itself `empty` is still 1: no output may depend on `wr_en` or `wr_data` without a register in between. This keeps the writer's logic and the reader's logic in separate timing paths, so neither side's delay adds to the other's.
- While `empty = 1`, `rd_data` may hold any value.
- `full` and `empty` describe the stored entries in every cycle. The entry shown on `rd_data` counts as stored until it is read, so `full = 1` exactly when `DEPTH` entries are stored.
- Everything else is as in the main problem: the reset, `DEPTH` a power of two and at least 2, a write while `full = 1` or a read while `empty = 1` is ignored, a read and a write in the same cycle are each accepted or ignored based on `full` and `empty` before that edge, and entries come out in the order they went in.
