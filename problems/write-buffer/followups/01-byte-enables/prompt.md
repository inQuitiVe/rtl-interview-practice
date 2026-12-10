Stores now come in different widths, so each write carries byte enables. Build `write_buffer_be` with this exact interface:

```systemverilog
module write_buffer_be #(
  parameter int DEPTH  = 4,
  parameter int ADDR_W = 8,
  parameter int DATA_W = 32
) (
  input  logic                clk,
  input  logic                rst_n,
  // writes from the core
  input  logic                in_valid,
  output logic                in_ready,
  input  logic [ADDR_W-1:0]   in_addr,
  input  logic [DATA_W-1:0]   in_data,
  input  logic [DATA_W/8-1:0] in_be,
  // writes to memory
  output logic                mem_valid,
  input  logic                mem_ready,
  output logic [ADDR_W-1:0]   mem_addr,
  output logic [DATA_W-1:0]   mem_data,
  output logic [DATA_W/8-1:0] mem_be,
  // read lookup
  input  logic [ADDR_W-1:0]   rd_addr,
  output logic [DATA_W/8-1:0] rd_hit,
  output logic [DATA_W-1:0]   rd_data
);
```

- `DATA_W` is a multiple of 8. Byte k is bits `[8k+7:8k]` of the data, and byte enable bit k is 1 when the write writes byte k. `in_be` is never all zero when `in_valid = 1`.
- Each accepted write still drains on its own, in order, with its own byte enables: `mem_be` is the byte enables of the oldest held write, next to its `mem_addr` and `mem_data`. Bytes of `mem_data` whose `mem_be` bit is 0 can be anything.
- `rd_hit` has one bit per byte. Bit k is 1 exactly when some held write to `rd_addr` has byte enable k set, and byte k of `rd_data` is then byte k of the youngest such write. Bytes that no held write covers can be anything in `rd_data`. Stores of different widths leave a word whose bytes were written by different stores, so a read must take each byte from its own latest writer, and the bytes not covered here still come from memory.
- Everything else is as before: when a write is accepted, `in_ready`, `mem_valid`, which writes are held, and the lookup being combinational.
