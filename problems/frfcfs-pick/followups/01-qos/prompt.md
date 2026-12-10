Some masters cannot wait behind others, for example a display engine that must never run out of pixels to send to the screen. Give each request a priority class. Build `frfcfs_pick_qos`, which has the same behaviour and ports as `frfcfs_pick`, plus one more input:

```systemverilog
module frfcfs_pick_qos #(
  parameter int DEPTH = 8,
  parameter int WIDTH = $clog2(DEPTH),
  parameter int CAP   = 4
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             alloc_valid,
  input  logic [WIDTH-1:0] alloc_idx,
  input  logic             alloc_prio,
  input  logic [DEPTH-1:0] ready,
  input  logic [DEPTH-1:0] row_hit,
  output logic             pick_valid,
  output logic [WIDTH-1:0] pick_idx,
  input  logic             issue
);
```

- `alloc_prio` is the class of the new entry: 1 is high priority, 0 is low priority. At a rising edge with `alloc_valid = 1`, entry `alloc_idx` stores `alloc_prio` and keeps that class until it is issued. `alloc_prio` is ignored while `alloc_valid = 0`.
- The pick order among the valid ready entries is: high priority before low priority; within that class, row hits before misses; then the oldest. So `pick_idx` is the oldest ready high-priority row hit if there is one, else the oldest ready high-priority entry, else the oldest ready low-priority row hit, else the oldest ready low-priority entry. `pick_valid` is 1 when at least one valid entry is ready.
- The starvation guard is unchanged and ignores the classes: age and bypass counts follow allocation order over all entries, and an entry's count rises whenever a younger entry of either class is issued. When the oldest valid entry's count is `CAP`, only that entry may be picked, even if it is low priority and high-priority entries are ready; if it is not ready, nothing is picked. The guard overrides the classes because priority alone would let a steady flow of high-priority requests starve the low-priority ones.
- Reset, allocation, issue, the meaning of `ready` and `row_hit`, the combinational outputs and the parameter ranges are as in `frfcfs_pick`.
- You submit one file. If you reuse a module of your own inside it, put that module in the same file.
