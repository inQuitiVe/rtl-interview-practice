# FR-FCFS Request Picker

A DRAM controller keeps its pending requests in a queue of `DEPTH` entries, and in each cycle it picks the request to send to the DRAM next. Build that picker. It uses the FR-FCFS rule (first ready, first come, first served) with a guard against starvation. Entries are allocated in any free slot and leave in any order, so this extends the age tracker from your previous round: you may reuse that idea to keep the age order. You submit one file; if you reuse a module of your own, for example your `age_tracker`, put it in the same file. Build it with this exact interface:

```systemverilog
module frfcfs_pick #(
  parameter int DEPTH = 8,
  parameter int WIDTH = $clog2(DEPTH),
  parameter int CAP   = 4
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             alloc_valid,
  input  logic [WIDTH-1:0] alloc_idx,
  input  logic [DEPTH-1:0] ready,
  input  logic [DEPTH-1:0] row_hit,
  output logic             pick_valid,
  output logic [WIDTH-1:0] pick_idx,
  input  logic             issue
);
```

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. After reset every entry is invalid.
- `DEPTH` is at least 2 and not necessarily a power of two. `WIDTH` is `$clog2(DEPTH)`. `CAP` is at least 1. The design must work for any such values, not only the defaults.
- **Allocation:** each entry is either valid or invalid. When `alloc_valid = 1` at a rising edge, entry `alloc_idx` becomes valid and is the youngest valid entry; an entry is older than another when it was allocated earlier. `alloc_idx` is always an entry that is invalid before that edge; the user of the module guarantees it. `alloc_idx` is ignored while `alloc_valid = 0`.
- **Bank inputs:** `ready[i] = 1` means the timing of entry `i`'s bank allows its next command in this cycle. `row_hit[i] = 1` means entry `i` targets the row that is already open in its bank. Both may change in any cycle, independently of each other. Bits of invalid entries are ignored, and `row_hit[i]` counts only when `ready[i] = 1`.
- **Pick:** unless the starvation guard below applies, the rule is as follows. Among the valid entries with `ready = 1`, if any of them has `row_hit = 1`, `pick_idx` is the oldest of those row hits; otherwise `pick_idx` is the oldest of them. `pick_valid` is 1 when at least one valid entry is ready, and 0 otherwise; while it is 0, `pick_idx` can be anything. Hits go first because a hit needs only a column command, while a miss must first close the open row and open another one; among equals, the oldest goes first so requests keep their arrival order.
- `pick_valid` and `pick_idx` are combinational: they depend on the current entries and on the current `ready` and `row_hit`, with no clock delay.
- **Issue:** when `issue = 1` at a rising edge, the entry on `pick_idx` just before that edge is removed and becomes invalid. `issue` is 1 only in cycles where `pick_valid = 1`. Allocation and issue may happen at the same edge: the issued entry is removed, and the allocated entry, which is a different one, becomes the youngest.
- **Bypass count:** each valid entry has a bypass count, which is 0 when the entry is allocated. When an entry is issued, every valid entry older than it, ready or not, has its count increased by one, because it was passed over; the count stops at `CAP`. Entries younger than the issued one, including an entry allocated at the same edge, keep their counts.
- **Starvation guard:** when the oldest valid entry's count is `CAP`, only that entry may be picked: `pick_valid` is 1 exactly when its `ready` bit is 1, and `pick_idx` is then that entry, even if other ready entries are row hits. Once it is issued, the same rule applies to the new oldest entry. This guard exists because, with ready hits always first, a steady stream of row hits could keep an old row miss waiting forever.
- The state of the entries (validity, age order and counts) changes only at a rising edge of `clk` or in reset.
