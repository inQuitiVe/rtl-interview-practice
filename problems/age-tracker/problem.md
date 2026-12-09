# Age Tracker

Design a module that tracks the relative age of `DEPTH` entries, for example the slots of an issue queue. Entries are allocated and freed in any order, and at every moment the module must report how old each entry is compared to the others. Build it with this exact interface:

```systemverilog
module age_tracker #(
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

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. After reset every entry is invalid.
- `DEPTH` is at least 2 and not necessarily a power of two. `WIDTH` is `$clog2(DEPTH)`.
- Each entry is either valid or invalid. For a valid entry, `age[i]` is its rank by allocation time among the valid entries: 0 for the most recently allocated entry, up to n - 1 for the oldest, where n is the number of valid entries. So the ages of the valid entries are always exactly 0, 1, ..., n - 1, each once. An invalid entry shows `age = DEPTH - 1`.
- Allocation: when `alloc_valid = 1` at a rising edge, entry `alloc_idx` becomes valid with age 0, and every entry that was already valid becomes one older (age + 1). `alloc_idx` is always an invalid entry; the user of the module guarantees it.
- Deallocation: when `dealloc_valid = 1` at a rising edge, entry `dealloc_idx` becomes invalid (age `DEPTH - 1`), and every valid entry that was older than it (greater age) becomes one younger (age - 1), so the ranks stay without gaps. `dealloc_idx` is always a valid entry.
- Both in the same cycle is allowed, always with `alloc_idx != dealloc_idx`. Both take effect: the freed entry is removed and the new entry becomes the youngest. The net effect: entries younger than the freed one get one older, and entries older than it keep their age.
- The values of `alloc_idx` and `dealloc_idx` are ignored while the matching valid signal is 0.
- `age` changes only at a rising edge of `clk` or in reset.
