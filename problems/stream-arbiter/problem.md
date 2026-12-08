# Valid/Ready Stream Arbiter

Merge two valid/ready streams into one output stream, fairly and without adding any latency, with this exact interface:

```systemverilog
module stream_arb2 #(
  parameter int WIDTH = 8
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             in0_valid,
  output logic             in0_ready,
  input  logic [WIDTH-1:0] in0_data,
  input  logic             in1_valid,
  output logic             in1_ready,
  input  logic [WIDTH-1:0] in1_data,
  output logic             out_valid,
  input  logic             out_ready,
  output logic [WIDTH-1:0] out_data
);
```

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. While `rst_n` is low, both senders keep their `valid` at 0. After reset no word is waiting on the output and no transfer has completed yet.
- `WIDTH` is at least 1.
- Two senders share one output stream. A word moves across a port on a rising edge where that port's `valid` and `ready` are both 1.
- Both senders follow the usual rule: once a sender sets `valid` to 1, it keeps `valid` at 1 and its data unchanged until the word is taken. The receiver may hold `out_ready` at 0 for any number of cycles.
- **No added latency:** in any cycle where at least one input is valid, `out_valid` is 1 and `out_data` is the word of the input chosen in that cycle. In that cycle the chosen input's `ready` equals `out_ready`, and the other input's `ready` is 0 if that input is valid. With no input valid, `out_valid` is 0. The `ready` of an input whose `valid` is 0 may have any value.
- **Stable output:** a word is *waiting* in the cycle after a rising edge where `out_valid` is 1 and `out_ready` is 0. In that cycle the output shows the same word: `out_valid` is still 1 and `out_data` is unchanged. The arbiter must not switch to the other input while a word is waiting.
- **Fair choice:** when no word is waiting and both inputs are valid, the choice goes to the input that did not complete the most recent transfer, whether or not the other input was valid at that transfer. Before any transfer has completed since reset, input 0 wins. When only one input is valid, it is chosen.
- Every word sent is delivered exactly once, in order for each input, and no word appears that was not sent.
