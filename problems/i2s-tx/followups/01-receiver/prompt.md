Now build the other end of the link. `bclk`, `ws` and `sd` come from an external I2S master, in exactly the format of the main problem, and your receiver runs on its own `clk`. Build `i2s_rx` with this exact interface:

```systemverilog
module i2s_rx #(
  parameter int WIDTH = 16
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             bclk,
  input  logic             ws,
  input  logic             sd,
  output logic             out_valid,
  output logic [WIDTH-1:0] out_left,
  output logic [WIDTH-1:0] out_right
);
```

- `WIDTH` is at least 2.
- The format is the one from the main problem: a slot is one `bclk` period, from a falling edge to the next; a frame is `WIDTH` slots with `ws` = 0 (left) and then `WIDTH` slots with `ws` = 1 (right); each channel is sent MSB first, starting in the slot right after `ws` changes, so the slot in which `ws` changes carries the LSB of the channel that just ended. In particular, the right LSB of a frame comes in the slot in which `ws` falls to 0 again.
- `bclk`, `ws` and `sd` are not synchronous to `clk`: they come from another chip and may change at any time, so they must pass through synchronizers before your logic uses them.
- `bclk` is much slower than `clk`: every high phase and every low phase of `bclk` lasts at least 4 `clk` cycles. The phases need not be equal, and their lengths may change from one phase to the next.
- `ws` and `sd` change only at a falling edge of `bclk` or within one `clk` cycle after it, so they are stable around every rising edge.
- The receiver must find the rising edges of `bclk` and sample `ws` and `sd` at each of them, once per slot.
- **Alignment after reset.** A frame counts only if it starts at a `ws` fall seen by the receiver: it sampled `ws` = 1 at one rising edge of `bclk` and `ws` = 0 at the next, both after reset, and that second slot is the frame's first slot. Whatever is received before the first such `ws` fall belongs to a partial frame and is dropped. From then on, every frame counts.
- **Output.** When a counted frame is complete, that is when its right LSB has been sampled, `out_valid` is 1 for exactly one `clk` cycle, with `out_left` and `out_right` holding the frame's left and right samples. The rising edge of `clk` that starts this pulse comes after the rising edge of `bclk` that carried the right LSB, and at most 6 `clk` cycles after it. At all other times `out_valid` is 0, and `out_left` and `out_right` may hold any value while `out_valid` is 0.
- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. During reset `out_valid` is 0. The master keeps running during reset, and reset may come in the middle of a frame. `rst_n` is released while `bclk` is low, at least 4 `clk` cycles after its falling edge and at least 4 `clk` cycles before its next rising edge.
