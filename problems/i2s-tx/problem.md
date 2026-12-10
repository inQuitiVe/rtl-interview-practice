# I2S Transmitter

Design the sending end of an I2S-style stereo audio link: the module is the clock master, generating the bit clock `bclk` and the word select `ws` itself, and sends one stereo sample per frame on the serial data line `sd`. Design it with this exact interface:

```systemverilog
module i2s_tx #(
  parameter int WIDTH    = 16,
  parameter int BCLK_DIV = 2
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             in_valid,
  output logic             in_ready,
  input  logic [WIDTH-1:0] in_left,
  input  logic [WIDTH-1:0] in_right,
  output logic             bclk,
  output logic             ws,
  output logic             sd
);
```

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. During reset `bclk`, `ws` and `sd` are 0.
- `WIDTH` is at least 2 and `BCLK_DIV` is at least 1. The design must work for any such values, not only the defaults.
- **Cycle numbers.** Cycles are counted from reset: cycle 0 is the clock cycle that ends at the first rising edge of `clk` at which `rst_n` is 1, and cycle k is the cycle right after the k-th such edge. In cycle 0 the outputs still have their reset values.
- **Bit clock.** `bclk` runs all the time after reset, whether or not there is data: in cycle k it is 0 when k / `BCLK_DIV` (rounded down) is even and 1 when it is odd. So it starts with a low phase in cycle 0, and every low phase and every high phase lasts exactly `BCLK_DIV` cycles.
- **Slots.** A slot is one `bclk` period, from a falling edge to the next falling edge: slot s is cycles 2·s·`BCLK_DIV` to 2·(s+1)·`BCLK_DIV` − 1. Slot 0 starts in cycle 0, and every later slot starts in a cycle in which `bclk` falls (is 0 after being 1 in the cycle before). `ws` and `sd` change only when a slot starts, so each holds one value for a whole slot. A receiver samples them at the rising edge of `bclk` in the middle of each slot. For `BCLK_DIV` = 2:

```
cycle  0  1  2  3  4  5  6  7  8  9  ...
bclk   0  0  1  1  0  0  1  1  0  0  ...
slot   0  0  0  0  1  1  1  1  2  2  ...
```

- **Frames.** A frame is 2·`WIDTH` slots; frame 0 starts with slot 0. In every frame, `ws` = 0 for the first `WIDTH` slots (the left half) and `ws` = 1 for the last `WIDTH` slots (the right half).
- **Data, MSB first, one slot late.** Each frame sends one stereo sample (L, R), most significant bit first, one slot after the `ws` change: a channel's MSB goes out in the slot right after `ws` changes, and its LSB in the slot in which `ws` changes next. For `WIDTH` = 4, with (L, R) the frame's sample and R' the previous frame's right sample:

```
slot of the frame   0      1     2     3     4     5     6     7     0 of the next frame
ws                  0      0     0     0     1     1     1     1     0
sd                  R'[0]  L[3]  L[2]  L[1]  L[0]  R[3]  R[2]  R[1]  R[0]
```

- In general: slot 0 carries bit 0 of the previous frame's right sample; slots 1 … `WIDTH`−1 carry L[`WIDTH`−1] … L[1]; slot `WIDTH` (the first with `ws` = 1) carries L[0]; slots `WIDTH`+1 … 2·`WIDTH`−1 carry R[`WIDTH`−1] … R[1]; and R[0] goes out in slot 0 of the next frame. In slot 0 of frame 0, right after reset, `sd` = 0.
- **Samples in.** A sample (`in_left`, `in_right`) is transferred at a rising edge of `clk` at which `in_valid` and `in_ready` are both 1. The sender may change `in_valid`, `in_left` and `in_right` in any cycle; only the values at a transfer count. `in_valid` is 0 in cycle 0.
- **Holding place.** The module has room for exactly one waiting sample. After reset the place is empty. From cycle 1 on, `in_ready` is 1 exactly when the place is empty; a transfer fills it.
- **Taking a sample.** At the rising edge of `clk` that starts slot 1 of a frame (the left MSB is about to go out), the waiting sample, if there is one, becomes the frame's sample (L, R) and the place becomes empty, so `in_ready` is 1 in the cycle that follows. A sample transferred at that same edge was not waiting yet: it stays in the place for the next frame. If no sample is waiting at that edge, the frame is an underrun and sends 0 for both channels (so the next frame's slot 0 carries 0 too).
- Every transferred sample is sent exactly once, in the order transferred, left then right.
