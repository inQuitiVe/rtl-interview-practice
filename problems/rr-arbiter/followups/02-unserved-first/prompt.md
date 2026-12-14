Round-robin can still make a requester wait longer than it should. Say requester 3 is idle when the priority moves past it, and asks one cycle later: it now waits behind requesters that were already granted since its own last turn. Fix this by remembering who has been served in the current round. Build `rr_arbiter_fair`, with the same parameter and ports as `rr_arbiter`:

```systemverilog
module rr_arbiter_fair #(
  parameter int N = 4
) (
  input  logic         clk,
  input  logic         rst_n,
  input  logic [N-1:0] req,
  output logic [N-1:0] grant
);
```

- Keep one served bit per requester. Reset clears every served bit, and the highest priority starts at requester 0 as before.
- In each cycle, the requesters that are asking and not yet served this round go first. If there is at least one, the grant goes to the first of them at or after the highest-priority position, searching upward and wrapping from `N-1` back to 0, as in `rr_arbiter` but over these requesters only. So a requester the priority passed while it was idle still beats one that was already served this round.
- If every requester that is asking has already been served this round, the round ends: the grant goes to the first asking requester at or after the highest-priority position, as in `rr_arbiter`, and the new round starts with only that winner marked served.
- When requester `i` is granted, its served bit is set from the next cycle on, and the highest priority moves to `i+1` (0 after `N-1`), as before. A served bit stays set until its round ends, even if that requester stops asking. In a cycle with no request there is no grant, and neither the served bits nor the priority change.
- Everything else is as in `rr_arbiter`: `grant` depends on `req` in the same cycle, at most one bit is set and only for an asking requester, exactly one is set whenever any `req` bit is 1, `N` is at least 2 and need not be a power of two, and reset is the same.
- You submit one file. If you reuse a module of your own inside it, put that module in the same file.

An example with `N = 4`, after the priority has reached 3 with requesters 1 and 2 served this round:

```text
cycle  req       grant  served after       priority after
1      0, 1, 2   0      0, 1, 2            1
2      1, 2, 3   3      0, 1, 2, 3         0
3      1, 2      1      1 (a new round)    2
```

In cycle 2, plain round-robin would grant 1, and requester 3 would wait behind 1 and 2, though both were already served this round.
