// Mutant (bank validation): the write happens at the AW transfer with whatever is on wdata and wstrb at
// that moment, and the B response is raised right away; W transfers are accepted and ignored.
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

  function automatic logic [ADDR_WIDTH-3:0] index_of(logic [ADDR_WIDTH-1:0] addr);
    return addr[ADDR_WIDTH-1:2];
  endfunction

  function automatic logic mapped(logic [ADDR_WIDTH-1:0] addr);
    return 32'(index_of(addr)) < N_REGS;
  endfunction

  // ---------------- Write side ----------------
  assign awready = !bvalid;
  assign wready  = 1'b1;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      bvalid <= 1'b0;
      bresp  <= OKAY;
      for (int i = 0; i < N_REGS; i++) regs[i] <= '0;
    end else if (awvalid && awready) begin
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
