The controller now drives an instruction register and two data registers, which are shifted in from `tdi` and out on `tdo`. Build `jtag_tap_regs` with this exact interface:

```systemverilog
module jtag_tap_regs #(
  parameter logic [31:0] IDCODE_VALUE = 32'h1234_5679
) (
  input  logic       tck,
  input  logic       trst_n,
  input  logic       tms,
  input  logic       tdi,
  output logic       tdo,
  output logic       tdo_en,
  output logic [3:0] state,
  output logic [3:0] ir
);
```

- The state machine, its codes on `state`, and the asynchronous reset `trst_n` are exactly as in `jtag_tap`. `tdi`, like `tms`, is sampled at rising edges of `tck` and changes only between edges.
- `ir` is the current instruction: `4'b0001` is IDCODE and `4'b1111` is BYPASS; any other value also selects the BYPASS register. Whenever the state is TEST_LOGIC_RESET (including while `trst_n` is 0), `ir` is `4'b0001`. Apart from that, `ir` changes only by the UPDATE_IR action below, so after the controller leaves TEST_LOGIC_RESET it stays IDCODE until the next update.
- There are three shift registers: a 4-bit IR shift register, a 32-bit IDCODE register and a 1-bit BYPASS register. The selected data register is the IDCODE register when `ir` is IDCODE, and the BYPASS register for every other value of `ir`.
- At each rising edge of `tck` with `trst_n` = 1, according to the state before the edge:
  - CAPTURE_IR: the IR shift register loads `4'b0001`.
  - SHIFT_IR: the IR shift register shifts toward bit 0: bit 3 takes `tdi`, and each other bit takes the bit above it.
  - UPDATE_IR: `ir` takes the value of the IR shift register.
  - CAPTURE_DR: the selected data register loads its capture value: `IDCODE_VALUE` for the IDCODE register, 0 for the BYPASS register.
  - SHIFT_DR: the selected data register shifts toward bit 0 and takes `tdi` into its top bit (bit 31 of the IDCODE register; the BYPASS register's single bit simply takes `tdi`).
  - In every other state these registers keep their values.
- `tdo_en` changes only at falling edges of `tck`, and when `trst_n` falls: it is 0 as soon as `trst_n` is 0 and stays 0 while `trst_n` is 0. At each falling edge, according to the current state:
  - SHIFT_IR: `tdo_en = 1` and `tdo` takes bit 0 of the IR shift register;
  - SHIFT_DR: `tdo_en = 1` and `tdo` takes bit 0 of the selected data register;
  - any other state: `tdo_en = 0`.
- While `tdo_en` is 0, `tdo` may have any value. While `tdo_en` is 1, `tdo` holds the value set at the last falling edge.
- So every register comes out on `tdo` bit 0 first, half a cycle before the rising edge that shifts that bit out. For example, a DR scan right after reset reads the IDCODE: at the 32 rising edges whose state before the edge is SHIFT_DR, `tdo` holds bits 0, 1, ..., 31 of `IDCODE_VALUE`. Through the BYPASS register, a bit sampled from `tdi` at one rising edge in SHIFT_DR is on `tdo` at the next rising edge in SHIFT_DR.
- `IDCODE_VALUE` always has bit 0 = 1.
