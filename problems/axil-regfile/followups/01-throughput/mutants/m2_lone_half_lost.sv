// Mutant (bank validation): no holding slots. awready and wready simply follow "the B register is free"
// (!bvalid || bready), but the write is only done when AW and W arrive in the same cycle, so an AW or
// W that arrives alone is taken and lost, and its write never gets a response.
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
  localparam logic [1:0] OKAY   = 2'b00;
  localparam logic [1:0] SLVERR = 2'b10;

  logic [31:0] regs [N_REGS];

  function automatic logic [ADDR_WIDTH-3:0] index_of(logic [ADDR_WIDTH-1:0] addr);
    return addr[ADDR_WIDTH-1:2];
  endfunction

  function automatic logic mapped(logic [ADDR_WIDTH-1:0] addr);
    return 32'(index_of(addr)) < N_REGS;
  endfunction

  // ---------------- Write side ----------------
  logic b_free;
  logic do_write;

  assign b_free   = !bvalid || bready;
  assign awready  = b_free;
  assign wready   = b_free;
  assign do_write = awvalid && wvalid && b_free;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      bvalid <= 1'b0;
      bresp  <= OKAY;
      for (int i = 0; i < N_REGS; i++) regs[i] <= '0;
    end else if (do_write) begin
      bvalid <= 1'b1;
      bresp  <= mapped(awaddr) ? OKAY : SLVERR;
      if (mapped(awaddr))
        for (int k = 0; k < 4; k++)
          if (wstrb[k]) regs[index_of(awaddr)][8*k +: 8] <= wdata[8*k +: 8];
    end else if (bready) begin
      bvalid <= 1'b0;
    end
  end

  // ---------------- Read side ----------------
  logic                  ar_full;
  logic [ADDR_WIDTH-1:0] ar_slot;
  logic                  do_read;
  logic [ADDR_WIDTH-1:0] rd_addr;

  assign arready = !ar_full;
  assign do_read = (ar_full || arvalid) && (!rvalid || rready);
  assign rd_addr = ar_full ? ar_slot : araddr;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      ar_full <= 1'b0;
      ar_slot <= '0;
      rvalid  <= 1'b0;
      rdata   <= '0;
      rresp   <= OKAY;
    end else if (do_read) begin
      ar_full <= 1'b0;
      rvalid  <= 1'b1;
      rdata   <= mapped(rd_addr) ? regs[index_of(rd_addr)] : 32'h0;
      rresp   <= mapped(rd_addr) ? OKAY : SLVERR;
    end else begin
      if (rready) rvalid <= 1'b0;
      if (arvalid && arready) begin
        ar_full <= 1'b1;
        ar_slot <= araddr;
      end
    end
  end
endmodule
