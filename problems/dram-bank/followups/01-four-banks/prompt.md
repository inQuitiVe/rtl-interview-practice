Four banks now share one command bus, still with at most one command per edge. Build `dram_rank` with this exact interface:

```systemverilog
module dram_rank #(
  parameter int ROW_W = 4,
  parameter int T_RCD = 3,
  parameter int T_RP  = 3,
  parameter int T_RAS = 8,
  parameter int T_WR  = 4,
  parameter int T_RTP = 2,
  parameter int T_RRD = 2,
  parameter int T_FAW = 10
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             cmd_valid,
  input  logic [1:0]       cmd,
  input  logic [1:0]       cmd_bank,
  input  logic [ROW_W-1:0] cmd_row,
  output logic [3:0]       is_open,
  output logic [ROW_W-1:0] open_row [0:3],
  output logic [3:0]       act_ok,
  output logic [3:0]       rd_ok,
  output logic [3:0]       wr_ok,
  output logic [3:0]       pre_ok
);
```

- A command goes to bank `cmd_bank`. `cmd` and `cmd_row` mean what they meant in the main problem. `cmd_bank`, `cmd` and `cmd_row` are ignored when `cmd_valid = 0`.
- Each bank follows all of the main problem's rules on its own. Bit b of `is_open`, `act_ok`, `rd_ok`, `wr_ok` and `pre_ok`, and `open_row[b]`, belong to bank b and mean what they meant in the main problem.
- Two more rules apply to ACTs across all banks. First, an ACT to any bank must be at least `T_RRD` after the previous ACT to any bank. Each activation draws a burst of current, and the supply limits how close together two of them can be.
- Second, at most four ACTs may be issued in any window of `T_FAW` cycles: an ACT at edge n is legal only if fewer than four ACTs were issued since reset, or the fourth most recent ACT was at edge n - `T_FAW` or earlier. This is the same power limit, over a longer window.
- `act_ok[b]` is 1 exactly when an ACT to bank b would be legal at the next rising edge: bank b's own rule and both rules above hold. `rd_ok`, `wr_ok` and `pre_ok` follow only their own bank's rules.
- All `T_*` are at least 1, and `T_RAS >= T_RCD`. The design must work for any such values, not only the defaults.
- Reset is as before. After reset every bank is closed, and no earlier ACT counts toward `T_RRD` or `T_FAW`.
- You may reuse your `dram_bank` from the main problem. If you do, put it in the same file as `dram_rank`: the testbench does not provide it.
