// Mutant (bank validation): one state machine serves both directions. While a B response waits for
// bready no read is accepted, and while an R response waits for rready no write is performed.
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

  typedef enum logic [1:0] {IDLE, WRESP, RRESP} state_t;

  state_t      state;
  logic [31:0] regs [N_REGS];

  function automatic logic [ADDR_WIDTH-3:0] index_of(logic [ADDR_WIDTH-1:0] addr);
    return addr[ADDR_WIDTH-1:2];
  endfunction

  function automatic logic mapped(logic [ADDR_WIDTH-1:0] addr);
    return 32'(index_of(addr)) < N_REGS;
  endfunction

  // The address and the data are collected in holding registers, in any order.
  logic                  aw_full;
  logic [ADDR_WIDTH-1:0] aw_addr;
  logic                  w_full;
  logic [31:0]           w_data;
  logic [3:0]            w_strb;

  assign awready = !aw_full;
  assign wready  = !w_full;
  assign arready = (state == IDLE) && !(aw_full && w_full);  // a complete write goes first
  assign bvalid  = (state == WRESP);
  assign rvalid  = (state == RRESP);

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      state   <= IDLE;
      aw_full <= 1'b0;
      aw_addr <= '0;
      w_full  <= 1'b0;
      w_data  <= '0;
      w_strb  <= '0;
      bresp   <= OKAY;
      rdata   <= '0;
      rresp   <= OKAY;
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
      case (state)
        IDLE: begin
          if (aw_full && w_full) begin
            aw_full <= 1'b0;
            w_full  <= 1'b0;
            bresp   <= mapped(aw_addr) ? OKAY : SLVERR;
            if (mapped(aw_addr))
              for (int k = 0; k < 4; k++)
                if (w_strb[k]) regs[index_of(aw_addr)][8*k +: 8] <= w_data[8*k +: 8];
            state <= WRESP;
          end else if (arvalid) begin
            rdata <= mapped(araddr) ? regs[index_of(araddr)] : 32'h0;
            rresp <= mapped(araddr) ? OKAY : SLVERR;
            state <= RRESP;
          end
        end
        WRESP: if (bready) state <= IDLE;
        RRESP: if (rready) state <= IDLE;
        default: state <= IDLE;
      endcase
    end
  end
endmodule
