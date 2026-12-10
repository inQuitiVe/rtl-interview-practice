The master now issues a new request in every cycle, and the register file has to keep up. Build `axil_regfile_fast` with this exact interface:

```systemverilog
module axil_regfile_fast #(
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

- Every rule of `axil_regfile` still applies: reset, the handshakes, writes with byte strobes, reads, unmapped indexes and SLVERR, the order of the responses, holding a waiting B or R response unchanged until it is taken, independent directions, reading a register that is being written, and the progress bounds.
- **Full write rate:** suppose every earlier write has had its B transfer, and from cycle t on the master sends a stream of writes: the first write's AW and W are both offered in cycle t, each next AW (and each next W) is offered in the cycle right after the previous one transfers, so `awvalid` and `wvalid` stay 1, and `bready` stays 1. Then for every N ≥ 1, the first N writes of the stream have all had their B transfer within N + 3 cycles, that is at a rising edge no later than the one that ends cycle t + N + 2. After a short start-up, one write completes in every cycle.
- **Full read rate:** likewise, suppose every earlier read has had its R transfer, the first AR is offered in cycle t, each next AR in the cycle right after the previous one transfers, and `rready` stays 1. Then for every N ≥ 1, the first N reads have all had their R transfer by the rising edge that ends cycle t + N + 2.
- Both rates hold at the same time: a write stream and a read stream can run side by side.
