// Reference solution (bank validation only; never shown to the user).
// Each request is served straight from the bus in the cycle it arrives, as long as its response slot
// is free or is being emptied in the same cycle (B taken while a new write comes in). A request that
// cannot be served yet (its partner half is missing, or the response is stalled) is caught in a
// one-entry holding slot per channel; the channel's ready is 0 only while that slot is full.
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
  logic                  aw_full, w_full;  // holding slots
  logic [ADDR_WIDTH-1:0] aw_slot;
  logic [31:0]           wd_slot;
  logic [3:0]            ws_slot;
  logic                  b_free;           // the B register can take a new response at this edge
  logic                  do_write;
  logic [ADDR_WIDTH-1:0] wr_addr;
  logic [31:0]           wr_data;
  logic [3:0]            wr_strb;

  assign awready  = !aw_full;
  assign wready   = !w_full;
  assign b_free   = !bvalid || bready;
  assign do_write = (aw_full || awvalid) && (w_full || wvalid) && b_free;
  assign wr_addr  = aw_full ? aw_slot : awaddr;
  assign wr_data  = w_full ? wd_slot : wdata;
  assign wr_strb  = w_full ? ws_slot : wstrb;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      aw_full <= 1'b0;
      aw_slot <= '0;
      w_full  <= 1'b0;
      wd_slot <= '0;
      ws_slot <= '0;
      bvalid  <= 1'b0;
      bresp   <= OKAY;
      for (int i = 0; i < N_REGS; i++) regs[i] <= '0;
    end else if (do_write) begin
      // A half taken from the bus at this edge is used right away; a half from a slot empties it.
      aw_full <= 1'b0;
      w_full  <= 1'b0;
      bvalid  <= 1'b1;
      bresp   <= mapped(wr_addr) ? OKAY : SLVERR;
      if (mapped(wr_addr))
        for (int k = 0; k < 4; k++)
          if (wr_strb[k]) regs[index_of(wr_addr)][8*k +: 8] <= wr_data[8*k +: 8];
    end else begin
      if (bready) bvalid <= 1'b0;
      if (awvalid && awready) begin
        aw_full <= 1'b1;
        aw_slot <= awaddr;
      end
      if (wvalid && wready) begin
        w_full  <= 1'b1;
        wd_slot <= wdata;
        ws_slot <= wstrb;
      end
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
