# Skid Buffer

Put a register stage into a valid/ready stream so that no signal passes straight through it, without losing throughput. Design it with this exact interface:

```systemverilog
module skid_buffer #(
  parameter int WIDTH = 8
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             in_valid,
  output logic             in_ready,
  input  logic [WIDTH-1:0] in_data,
  output logic             out_valid,
  input  logic             out_ready,
  output logic [WIDTH-1:0] out_data
);
```

## Behavior

- A word moves across a port on a rising edge where that port's `valid` and `ready` are both 1.
- **Registered outputs:** `in_ready`, `out_valid` and `out_data` depend only on flip-flops inside the module, with no combinational path from any input. They change only at a rising edge of `clk` or in reset.
- **No loss, in order:** every word taken on the input comes out exactly once, in the order it went in.
- **Stable output:** once `out_valid` is 1, `out_valid` stays 1 and `out_data` holds its value until the word is taken (`out_ready = 1` on a rising edge).
- **Full throughput:** while `in_valid` and `out_ready` both stay 1, one word passes per cycle, with `in_ready` and `out_valid` both 1 every cycle once the first word is through.
- `rst_n` is an active-low asynchronous reset. After reset the buffer is empty: `out_valid` is 0, and `in_ready` is 1 within two cycles.
- The upstream side follows the usual rules: once `in_valid` is 1, it stays 1 with `in_data` unchanged until the word is taken.
