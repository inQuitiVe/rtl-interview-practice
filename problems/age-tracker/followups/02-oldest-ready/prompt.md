Add a selection of the oldest ready entry. Build `age_tracker_pick`, which has the same behaviour and ports as `age_tracker`, plus three more ports:

```systemverilog
module age_tracker_pick #(
  parameter int DEPTH = 16,
  parameter int WIDTH = $clog2(DEPTH)
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             alloc_valid,
  input  logic [WIDTH-1:0] alloc_idx,
  input  logic             dealloc_valid,
  input  logic [WIDTH-1:0] dealloc_idx,
  output logic [WIDTH-1:0] age [0:DEPTH-1],
  input  logic [DEPTH-1:0] ready,
  output logic             pick_valid,
  output logic [WIDTH-1:0] pick_idx
);
```

- `ready[i]` says that entry `i` could be issued this cycle. It can change at any time, in particular it is independent of the clock edges.
- `pick_valid` is 1 when at least one valid entry has its `ready` bit set, and 0 otherwise. `pick_idx` is then the index of the oldest valid entry that is ready, that is the one with the largest age. When `pick_valid` is 0, `pick_idx` can be anything.
- `ready` bits of invalid entries must be ignored.
- `pick_valid` and `pick_idx` are combinational: they depend on the current ages and on the current `ready`, with no clock delay. They show the ages as they are before the next rising edge.
- Allocation, deallocation, reset and `age` work exactly as in `age_tracker`, with `alloc_idx != dealloc_idx` when both happen in the same cycle.
