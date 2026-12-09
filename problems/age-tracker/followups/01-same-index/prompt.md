Now `alloc_idx` may equal `dealloc_idx` in the same cycle. Build `age_tracker_si` with the same interface as `age_tracker`:

```systemverilog
module age_tracker_si #(
  parameter int DEPTH = 16,
  parameter int WIDTH = $clog2(DEPTH)
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             alloc_valid,
  input  logic [WIDTH-1:0] alloc_idx,
  input  logic             dealloc_valid,
  input  logic [WIDTH-1:0] dealloc_idx,
  output logic [WIDTH-1:0] age [0:DEPTH-1]
);
```

- When `alloc_valid = 1`, `dealloc_valid = 1` and `alloc_idx == dealloc_idx` at a rising edge, the entry is freed and immediately allocated again. In that case `dealloc_idx` is a valid entry. It stays valid and becomes the youngest (age 0); entries that were younger than it get one older; entries that were older than it keep their age.
- This also means an allocation can happen when all `DEPTH` entries are valid, as long as the same entry is freed in that cycle.
- Everything else is as before. Different indices in the same cycle are still allowed, `alloc_idx` is still an invalid entry whenever it differs from `dealloc_idx`, and `dealloc_idx` is still a valid entry.
