# Credit-Based Flow Control

Build the sending side of a link that uses credits for flow control. The receiver at the far end cannot push back, so the sender keeps count of the free space there and never sends a word that would not fit. Design it with this exact interface:

```systemverilog
module credit_tx #(
  parameter int WIDTH   = 8,
  parameter int CREDITS = 4
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             in_valid,
  output logic             in_ready,
  input  logic [WIDTH-1:0] in_data,
  output logic             out_valid,
  output logic [WIDTH-1:0] out_data,
  input  logic             credit_in
);
```

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. After reset the sender holds `CREDITS` credits, because the receiver's buffer is empty, and `out_valid = 0`.
- `CREDITS` is at least 1 and need not be a power of two. `WIDTH` is at least 1. The design must work for any such values, not only the defaults.
- **The receiver:** at the far end of the link, a receiver stores every word it gets in a buffer of exactly `CREDITS` words. It cannot push back, so every word sent must fit. Each time it frees one entry of its buffer, it returns one credit: `credit_in` is 1 for one cycle per credit, and credits may arrive in many consecutive cycles. The link may delay words and credits by any number of cycles.
- **Credit count:** sending a word uses one credit, and each cycle with `credit_in = 1` gives one back. The count changes only at rising edges of `clk`: at each rising edge it goes down by one if a word is accepted at that edge, and up by one if `credit_in` is 1 in the cycle that the edge ends. A word sent and a credit returned at the same edge leave the count unchanged. The credits the sender holds in a cycle are the count after the last rising edge.
- **Input:** a word is accepted at a rising edge where `in_valid` and `in_ready` are both 1. The upstream side keeps `in_valid` at 1 and `in_data` unchanged until its word is accepted.
- **`in_ready`:** in every cycle in which the sender holds at least one credit, `in_ready` is 1, whatever the value of `in_valid`. In a cycle in which it holds none, `in_ready` is 0, with one exception: if `credit_in = 1` in that same cycle, `in_ready` may be 1, so that the returning credit is used at once. Using it at once is allowed but not required.
- **Output:** a word accepted at a rising edge appears on `out_data`, with `out_valid = 1`, in the next clock cycle, for exactly that one cycle. In a cycle that carries no word, `out_valid` is 0 and `out_data` may hold any value. Words go out in the order they were accepted.
- As long as credits last, a word may be accepted in every cycle.
