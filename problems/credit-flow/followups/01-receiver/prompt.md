Now build the other end of the link: the receiver that stores the words and returns the credits. Build `credit_rx` with this exact interface:

```systemverilog
module credit_rx #(
  parameter int WIDTH   = 8,
  parameter int CREDITS = 4
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             in_valid,
  input  logic [WIDTH-1:0] in_data,
  output logic             out_valid,
  input  logic             out_ready,
  output logic [WIDTH-1:0] out_data,
  output logic             credit_out
);
```

- Words arrive from the link with no ready signal: a word arrives at a rising edge where `in_valid = 1`, with its value on `in_data`. The buffer holds exactly `CREDITS` words and sends them on in the order they arrived. `CREDITS` is at least 1 and need not be a power of two.
- The sender at the other end starts with `CREDITS` credits and sends a word only when it holds one; `credit_out` reaches it as its `credit_in`, possibly after some link delay. So `in_valid` never comes while the buffer is full, provided you return a credit only for an entry that is really free.
- Downstream is valid/ready: a word leaves at a rising edge where `out_valid` and `out_ready` are both 1. Downstream may hold `out_ready` at 0 for any number of cycles.
- `out_valid` is 1 in a cycle exactly when the buffer holds at least one word after the last rising edge, and `out_data` is then the oldest of those words. So a word that arrives at a rising edge is on the output from the next cycle at the earliest, and can leave at the next rising edge at the earliest. While `out_valid` is 0, `out_data` may hold any value.
- `credit_out` is 1 for exactly one cycle, in the cycle right after each rising edge where a word leaves, and 0 in every other cycle: one credit for each word that leaves.
- Reset is as before. After reset the buffer is empty, so `out_valid = 0`, and `credit_out = 0`.
