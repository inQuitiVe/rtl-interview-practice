# JTAG TAP Controller

Design the state machine of a JTAG test access port (TAP) controller. A test tool steps it through 16 states by driving `tms` while it clocks `tck`. Build it with this exact interface:

```systemverilog
module jtag_tap (
  input  logic       tck,
  input  logic       trst_n,
  input  logic       tms,
  output logic [3:0] state
);
```

## Behavior

- `tck` is the only clock. At each rising edge of `tck`, the controller moves from its current state to the next state given by the table below, chosen by the value of `tms` sampled at that edge. `tms` changes only between rising edges.
- `state` is the code of the current state, as given in the table. These codes are this problem's own numbering. `state` changes only at a rising edge of `tck` or when `trst_n` falls; it does not follow `tms` between edges.
- `trst_n` is an active-low asynchronous reset. As soon as it is 0, the state is TEST_LOGIC_RESET, without waiting for an edge of `tck`, and it stays TEST_LOGIC_RESET while `trst_n` is 0, whatever `tms` does. `trst_n` changes only between rising edges of `tck`, never at the same moment as one, and a low pulse may be shorter than one `tck` period. The first rising edge after `trst_n` returns to 1 already follows the table.

State codes and transitions:

```
code  state             next if tms = 0   next if tms = 1
   0  TEST_LOGIC_RESET  RUN_TEST_IDLE     TEST_LOGIC_RESET
   1  RUN_TEST_IDLE     RUN_TEST_IDLE     SELECT_DR_SCAN
   2  SELECT_DR_SCAN    CAPTURE_DR        SELECT_IR_SCAN
   3  CAPTURE_DR        SHIFT_DR          EXIT1_DR
   4  SHIFT_DR          SHIFT_DR          EXIT1_DR
   5  EXIT1_DR          PAUSE_DR          UPDATE_DR
   6  PAUSE_DR          PAUSE_DR          EXIT2_DR
   7  EXIT2_DR          SHIFT_DR          UPDATE_DR
   8  UPDATE_DR         RUN_TEST_IDLE     SELECT_DR_SCAN
   9  SELECT_IR_SCAN    CAPTURE_IR        TEST_LOGIC_RESET
  10  CAPTURE_IR        SHIFT_IR          EXIT1_IR
  11  SHIFT_IR          SHIFT_IR          EXIT1_IR
  12  EXIT1_IR          PAUSE_IR          UPDATE_IR
  13  PAUSE_IR          PAUSE_IR          EXIT2_IR
  14  EXIT2_IR          SHIFT_IR          UPDATE_IR
  15  UPDATE_IR         RUN_TEST_IDLE     SELECT_DR_SCAN
```

- A property of this table, not a separate rule: holding `tms = 1` for five rising edges of `tck` reaches TEST_LOGIC_RESET from any state.
