# AXI-Lite Register File

Build a bank of `N_REGS` 32-bit registers that a master reads and writes over an AXI4-Lite slave port (without the `prot` signals). All the protocol rules this problem uses are listed below. Design it with this exact interface:

```systemverilog
module axil_regfile #(
  parameter int ADDR_WIDTH = 6,
  parameter int N_REGS     = 8
) (
  input  logic                  clk,
  input  logic                  rst_n,
  // write address channel
  input  logic                  awvalid,
  output logic                  awready,
  input  logic [ADDR_WIDTH-1:0] awaddr,
  // write data channel
  input  logic                  wvalid,
  output logic                  wready,
  input  logic [31:0]           wdata,
  input  logic [3:0]            wstrb,
  // write response channel
  output logic                  bvalid,
  input  logic                  bready,
  output logic [1:0]            bresp,
  // read address channel
  input  logic                  arvalid,
  output logic                  arready,
  input  logic [ADDR_WIDTH-1:0] araddr,
  // read data channel
  output logic                  rvalid,
  input  logic                  rready,
  output logic [31:0]           rdata,
  output logic [1:0]            rresp
);
```

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. While `rst_n` is low, the master keeps `awvalid`, `wvalid` and `arvalid` at 0. After reset every register is 0 and no response is pending: `bvalid = 0` and `rvalid = 0`.
- `N_REGS` is at least 1, and `4*N_REGS` ≤ `2**ADDR_WIDTH`. Register i is at byte address `4*i`: the register index is the address with its two lowest bits dropped (`addr[ADDR_WIDTH-1:2]`), so the two lowest address bits are ignored. An index of `N_REGS` or more is **unmapped**.
- **Handshakes:** each of the five channels (AW, W, B, AR, R) has a `valid` and a `ready`. A transfer happens at a rising edge of `clk` where both are 1. The sender drives `valid` and the payload; once `valid` is 1, the sender keeps `valid` at 1 and the payload unchanged until the transfer happens. While `valid` is 0 the payload means nothing and may change freely. The master keeps this rule on AW (`awaddr`), W (`wdata`, `wstrb`) and AR (`araddr`). The module must keep it on B (`bresp`) and R (`rdata`, `rresp`). The module may wait for a `valid` before raising the matching `ready`. The master may hold `bready` and `rready` at 0 for any number of cycles.
- **Write:** a write is one AW transfer plus one W transfer; the n-th AW transfer and the n-th W transfer belong to the same write. They can arrive in either order, in the same cycle, or many cycles apart. Once both have arrived, the register is written: byte lane k (`wdata[8k+7:8k]`) only if `wstrb[k] = 1`, and the other lanes keep their values. Then the module sends exactly one B response with `bresp = 2'b00` (OKAY). For an unmapped index nothing is written and `bresp = 2'b10` (SLVERR). `bvalid` may be 1 only from the cycle after the later of the write's two transfers. B responses come in the order of the writes.
- **Read:** after an AR transfer the module sends exactly one R response: the register's value with `rresp = 2'b00`, or `rdata = 0` with `rresp = 2'b10` for an unmapped index. `rvalid` may be 1 only from the cycle after the AR transfer. R responses come in the order of the reads.
- **Independent directions:** a B response waiting for `bready` must not stop reads, and an R response waiting for `rready` must not stop writes. The module may handle one write and one read at a time: it may keep `awready` and `wready` at 0 while its B response waits, and `arready` at 0 while its R response waits.
- **Reading a register that is being written:** writes take effect one at a time, in the order of the writes. A read whose AR transfer happens at a rising edge where `bvalid` is 1 for a write, or at any later edge, returns the register with that write applied. A read whose AR transfer happens before that edge may return the register as it was just before that write or just after it.
- **Progress:** a cycle is the time between two rising edges. For a write, let cycle t be the latest of: the first cycle in which the master offers its AW (`awvalid` = 1 with its address), the first cycle in which it offers its W, and the cycle right after the previous write's B transfer. If `bready` is 1 in cycle t and in every cycle after it, `bvalid` for this write is 1 no later than cycle t + 4. For a read, let cycle t be the later of the first cycle in which the master offers its AR and the cycle right after the previous read's R transfer; if `rready` is 1 from cycle t on, `rvalid` for this read is 1 no later than cycle t + 4. Both bounds hold whatever the other direction is doing.
