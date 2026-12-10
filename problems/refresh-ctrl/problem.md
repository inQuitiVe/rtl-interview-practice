# DRAM Refresh Scheduler

DRAM stores each bit as charge in a tiny capacitor, and that charge leaks away, so every row must be refreshed regularly. A memory controller does this by issuing a REF (refresh) command on average once every `T_REFI` cycles, and each REF makes the memory unavailable for `T_RFC` cycles. This module decides in which cycles to issue REF. The names follow DRAM refresh, but the rules below are this problem's own rules. Build it with this exact interface:

```systemverilog
module refresh_ctrl #(
  parameter int T_REFI    = 20,
  parameter int T_RFC     = 6,
  parameter int MAX_OWED  = 8,
  parameter int MAX_AHEAD = 8
) (
  input  logic clk,
  input  logic rst_n,
  input  logic busy,
  output logic ref_go,
  output logic ref_urgent,
  output logic blocked
);
```

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. After reset nothing is owed, no refresh is in progress, and the interval timer starts from zero.
- All times are in clock cycles. `T_REFI > T_RFC >= 1`, `MAX_OWED >= 1` and `MAX_AHEAD >= 0`. The design must work for any such values, not only the defaults.
- `busy` comes from the rest of the controller and is 1 when requests are waiting. It may change in any cycle; it changes away from the rising edge of `clk`.
- The module keeps an owed count: the number of refreshes owed, which can be negative. One refresh becomes due every `T_REFI` cycles: at the `T_REFI`-th rising edge after reset is released, then at the `2*T_REFI`-th, and so on (count only edges at which `rst_n` is 1). Each due refresh adds one to the owed count, and each issued REF subtracts one. If both happen at the same edge, both count, so the owed count does not change. If either one were lost, the average refresh rate would drift away from one REF per `T_REFI` cycles.
- `ref_go = 1` in a cycle means that one REF is issued at the next rising edge. There is no handshake. `ref_go` follows these rules, in this order:
  - It is 0 while `blocked = 1`.
  - Otherwise it is 1 when the owed count is at least `MAX_OWED`, whatever `busy` is. The cells hold their data only for a limited time, so at most `MAX_OWED` refreshes may be postponed.
  - Otherwise it is 1 when `busy = 0` and the owed count is greater than `-MAX_AHEAD`. Refreshing early while idle, up to `MAX_AHEAD` refreshes ahead, leaves fewer refreshes to do in later busy periods.
  - Otherwise it is 0, so the refresh is postponed while `busy = 1`. A REF stops all traffic for `T_RFC` cycles, so it is better done when no requests are waiting.
- `ref_go` depends on `busy` in the same cycle, so a change of `busy` shows on `ref_go` before the next rising edge. This lets a REF use the very first cycle in which no requests wait.
- `ref_urgent` is 1 exactly when the owed count is at least `MAX_OWED`. The rest of the controller can use it to stop starting new requests, because this REF will not wait.
- A REF at edge n occupies the memory until edge n+`T_RFC`: the next command of any kind, REF included, may be issued at edge n+`T_RFC` or later. `blocked = 1` in a cycle means that no command may be issued at the next rising edge. So `blocked` is 1 in the cycles before edges n+1, ..., n+`T_RFC`-1, which is `T_RFC`-1 cycles, and 0 in every other cycle. With `T_RFC = 1`, `blocked` is never 1, and REFs may go out at back-to-back edges. `ref_go` may be 1 again in the cycle before edge n+`T_RFC`, so back-to-back REFs are exactly `T_RFC` edges apart. The memory cannot serve any request while it refreshes, so the rest of the controller holds its own commands while `blocked = 1`.
- These rules keep the owed count between `-MAX_AHEAD` and `MAX_OWED`. The upper bound holds because `T_RFC < T_REFI`.
- For example, with the defaults and `busy = 0` from reset, REFs are issued at edges 1, 7, 13, 19, ..., 49 and 55, and `blocked` is 1 in the 5 cycles after each of them. After edge 55 the owed count is -8 (2 due, 10 issued), so the next REF waits for the next due refresh and goes out at edge 61, then at 81, 101, and so on. With `busy = 1` from reset instead, the owed count reaches 8 at edge 160, `ref_urgent` and `ref_go` are 1 in the cycle after it, and REFs are issued at edges 161, 181, 201, and so on.
