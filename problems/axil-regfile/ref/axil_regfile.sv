// Reference solution (bank validation only; never shown to the user).
// Write side: the address and the data each wait in a holding register until the other one has
// arrived; then the register is written and the B response is loaded in the same edge. Read side: the
// register is read at the AR transfer into a held R response. The two sides share only the registers.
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
  localparam logic [1:0] OKAY   = 2'b00;
  localparam logic [1:0] SLVERR = 2'b10;

  logic [31:0] regs [N_REGS];

  // Register index of a byte address (the two low bits are ignored), and whether it is mapped.
  function automatic logic [ADDR_WIDTH-3:0] index_of(logic [ADDR_WIDTH-1:0] addr);
    return addr[ADDR_WIDTH-1:2];
  endfunction

  function automatic logic mapped(logic [ADDR_WIDTH-1:0] addr);
    return 32'(index_of(addr)) < N_REGS;
  endfunction

  // ---------------- Write side ----------------
  logic                  aw_full;   // an address has arrived and waits for its data
  logic [ADDR_WIDTH-1:0] aw_addr;
  logic                  w_full;    // data has arrived and waits for its address
  logic [31:0]           w_data;
  logic [3:0]            w_strb;
  logic                  do_write;  // both halves are here and the B slot is free (or being freed)

  assign awready  = !aw_full;
  assign wready   = !w_full;
  assign do_write = aw_full && w_full && (!bvalid || bready);

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      aw_full <= 1'b0;
      aw_addr <= '0;
      w_full  <= 1'b0;
      w_data  <= '0;
      w_strb  <= '0;
      bvalid  <= 1'b0;
      bresp   <= OKAY;
      for (int i = 0; i < N_REGS; i++) regs[i] <= '0;
    end else begin
      if (awvalid && awready) begin
        aw_full <= 1'b1;
        aw_addr <= awaddr;
      end
      if (wvalid && wready) begin
        w_full <= 1'b1;
        w_data <= wdata;
        w_strb <= wstrb;
      end
      if (do_write) begin
        // awready and wready are 0 in this cycle, so no new half can arrive at this edge.
        aw_full <= 1'b0;
        w_full  <= 1'b0;
        bvalid  <= 1'b1;
        bresp   <= mapped(aw_addr) ? OKAY : SLVERR;
        if (mapped(aw_addr))
          for (int k = 0; k < 4; k++)
            if (w_strb[k]) regs[index_of(aw_addr)][8*k +: 8] <= w_data[8*k +: 8];
      end else if (bready) begin
        bvalid <= 1'b0;
      end
    end
  end

  // ---------------- Read side ----------------
  assign arready = !rvalid;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      rvalid <= 1'b0;
      rdata  <= '0;
      rresp  <= OKAY;
    end else if (arvalid && arready) begin
      rvalid <= 1'b1;
      rdata  <= mapped(araddr) ? regs[index_of(araddr)] : 32'h0;
      rresp  <= mapped(araddr) ? OKAY : SLVERR;
    end else if (rready) begin
      rvalid <= 1'b0;
    end
  end
endmodule
