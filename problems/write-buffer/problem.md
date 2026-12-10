# Write Buffer with Read Forwarding

Build a write buffer that sits between a core and memory. The core posts each write into the buffer and moves on, and the buffer sends the writes to memory later. Reads from the core check the buffer first: a write does not need to wait for memory, but a read needs the latest value. Design the buffer with this exact interface:

```systemverilog
module write_buffer #(
  parameter int DEPTH  = 4,
  parameter int ADDR_W = 8,
  parameter int DATA_W = 16
) (
  input  logic              clk,
  input  logic              rst_n,
  // writes from the core
  input  logic              in_valid,
  output logic              in_ready,
  input  logic [ADDR_W-1:0] in_addr,
  input  logic [DATA_W-1:0] in_data,
  // writes to memory
  output logic              mem_valid,
  input  logic              mem_ready,
  output logic [ADDR_W-1:0] mem_addr,
  output logic [DATA_W-1:0] mem_data,
  // read lookup
  input  logic [ADDR_W-1:0] rd_addr,
  output logic              rd_hit,
  output logic [DATA_W-1:0] rd_data
);
```

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. After reset the buffer is empty.
- `DEPTH` is at least 2 and not necessarily a power of two. The design must work for any such value, not only the default.
- A write from the core is accepted at a rising edge where `in_valid = 1` and `in_ready = 1`. `in_ready` is 1 exactly when fewer than `DEPTH` writes are held. It depends only on the held writes, not on `mem_ready` in the same cycle. This keeps a combinational path from the memory side's ready to the core side out of the design.
- `mem_valid` is 1 exactly when at least one write is held, and `mem_addr` and `mem_data` are then the address and data of the oldest held write. That write drains (leaves the buffer) at a rising edge where `mem_valid = 1` and `mem_ready = 1`. While `mem_valid = 0`, `mem_addr` and `mem_data` can be anything.
- Writes go to memory in the order they were accepted, one memory write for each accepted write, including repeated writes to the same address: no write is merged or dropped. This way memory ends up with the last value written, and any other agent that watches memory sees the writes in order.
- A write accepted at a rising edge is held from that edge on, so it can appear on `mem_addr` and `mem_data` in the next cycle at the earliest. A write may be accepted and another one drained at the same rising edge.
- The read lookup is combinational. `rd_hit` is 1 exactly when some held write has address `rd_addr`, and `rd_data` is then the data of the youngest (most recently accepted) held write to that address. While `rd_hit = 0`, `rd_data` can be anything. A read sent to memory while a newer write to the same address still waits here would get the old value (read after write), and among several waiting writes to that address, the youngest holds the value the program wrote last (write after write).
- "Held" means accepted at an earlier rising edge and not yet drained at an earlier rising edge. So the write offered on `in_*` in the current cycle is not looked up yet, even if it is accepted at the coming edge, while the write that drains at the coming edge still is.
