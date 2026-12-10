# DRAM Bank Timing Tracker

A DRAM bank stores its data in many rows. To read or write, a memory controller first opens a row with ACT (activate), which copies the whole row into the bank's sense amplifiers, called the row buffer. It then reads or writes columns of the open row with RD and WR. Before it can open another row, it closes the open one with PRE (precharge). Each step takes time, so for every bank the controller tracks which commands are allowed in each cycle. The timing names below follow DRAM usage, but the rules are this problem's own simplified rules. Build the tracker for one bank, with this exact interface:

```systemverilog
module dram_bank #(
  parameter int ROW_W = 4,
  parameter int T_RCD = 3,
  parameter int T_RP  = 3,
  parameter int T_RAS = 8,
  parameter int T_WR  = 4,
  parameter int T_RTP = 2
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             cmd_valid,
  input  logic [1:0]       cmd,      // 0 ACT, 1 RD, 2 WR, 3 PRE
  input  logic [ROW_W-1:0] cmd_row,  // used by ACT only
  output logic             is_open,
  output logic [ROW_W-1:0] open_row,
  output logic             act_ok,
  output logic             rd_ok,
  output logic             wr_ok,
  output logic             pre_ok
);
```

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. After reset the bank is closed (precharged) and no timing limit is pending.
- `T_RCD`, `T_RP`, `T_RAS`, `T_WR` and `T_RTP` are times in clock cycles. Each is at least 1, and `T_RAS >= T_RCD`. `ROW_W` is at least 1. The design must work for any such values, not only the defaults.
- A command is issued at a rising edge of `clk` where `cmd_valid = 1`. `cmd` selects it: 0 ACT, 1 RD, 2 WR, 3 PRE. At most one command is issued per edge. `cmd_row` is the row to open and is used by ACT only. `cmd` and `cmd_row` are ignored when `cmd_valid = 0`.
- A command is only ever issued at an edge where it is legal, that is, when its `_ok` output was 1 in the cycle before that edge. The design does not need to check the commands it receives.
- "B at least T after A" means: if A was issued at edge n, B may be issued at edge n + T or later. So with T = 1, B may be issued at the very next edge.
- In every cycle, `act_ok`, `rd_ok`, `wr_ok` and `pre_ok` say whether that command would be legal at the next rising edge. Each must be exact: 1 when the command is legal, and 0 when it is not.
- `is_open` is 1 from the edge of an ACT until the edge of the next PRE, and 0 otherwise. While `is_open = 1`, `open_row` is the `cmd_row` given with that ACT. While `is_open = 0`, `open_row` may hold any value.
- ACT is legal only when the bank is closed, because the row buffer holds one row at a time. It must also be at least `T_RP` after the last PRE. Precharge needs this time to bring the bit lines back to their middle level, so that the next row can be sensed.
- RD and WR are legal only when the bank is open, because they access the row buffer. They must also be at least `T_RCD` after the ACT. The sense amplifiers need this time to sense the row before any column can be accessed. Column commands have no limit between each other in this problem, so RD and WR may be issued at every edge.
- PRE is legal only when the bank is open, and only when all three of these limits have passed; the latest one decides:
  - at least `T_RAS` after the ACT. Sensing a row on ACT drains the charge out of its cells, and the sense amplifiers need this time to write it back before the row is closed.
  - at least `T_RTP` after the last RD since that ACT, if there was one. The data of that read must leave the sense amplifiers before the row is closed.
  - at least `T_WR` after the last WR since that ACT, if there was one. The written data needs this time to be stored into the cells (write recovery). Real DRAM measures it from the end of the write data; here it is measured from the WR command.
- For example, with the default parameters: after an ACT at edge 10, RD and WR are legal from edge 13, so `rd_ok` is 1 from the cycle between edges 12 and 13. If a RD is issued at edge 17, PRE is legal from edge 19 (because of `T_RTP`), not from edge 18 (`T_RAS`). A PRE at edge 19 makes the next ACT legal from edge 22.
