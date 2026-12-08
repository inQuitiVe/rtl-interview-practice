# Round-Robin Arbiter

Design an arbiter that shares one resource among `N` requesters fairly, with this exact interface:

```systemverilog
module rr_arbiter #(
  parameter int N = 4
) (
  input  logic         clk,
  input  logic         rst_n,
  input  logic [N-1:0] req,
  output logic [N-1:0] grant
);
```

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles.
- `N` is at least 2 and need not be a power of two.
- `grant` depends on `req` in the same cycle: in any cycle, at most one bit of `grant` is 1, it is only ever set for a requester whose `req` bit is 1, and if any `req` bit is 1 then exactly one `grant` bit is 1. With no requests, `grant` is 0.
- Priority rotates. After reset, requester 0 has the highest priority, then 1, 2, and so on up to `N-1`.
- The grant goes to the first requesting index at or after the highest-priority position, searching upward and wrapping from `N-1` back to 0.
- When requester `i` is granted in a cycle, from the next cycle on the highest priority belongs to `i+1` (or 0 after `N-1`). In a cycle with no grant, the priority does not change.
