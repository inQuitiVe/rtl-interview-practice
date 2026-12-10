// Reference: ID ordering buffer that delivers every response in plain request order.
// Each slot remembers its request's ID and, once memory answers, its data. A circular queue holds
// the slot numbers in the order the requests were accepted; the response at its head is shown as
// soon as its answer is in. Same-ID order is kept because all order is kept.
module id_reorder #(
  parameter int SLOTS  = 4,
  parameter int ID_W   = 2,
  parameter int DATA_W = 8,
  parameter int TAG_W  = $clog2(SLOTS)
) (
  input  logic              clk,
  input  logic              rst_n,
  input  logic              req_valid,
  output logic              req_ready,
  input  logic [ID_W-1:0]   req_id,
  output logic              mreq_valid,
  output logic [TAG_W-1:0]  mreq_tag,
  input  logic              mrsp_valid,
  input  logic [TAG_W-1:0]  mrsp_tag,
  input  logic [DATA_W-1:0] mrsp_data,
  output logic              rsp_valid,
  input  logic              rsp_ready,
  output logic [ID_W-1:0]   rsp_id,
  output logic [DATA_W-1:0] rsp_data
);
  logic [SLOTS-1:0]  busy;              // slot in use: accepted, not yet delivered
  logic [SLOTS-1:0]  done;              // memory has answered the slot's request
  logic [ID_W-1:0]   id_q    [SLOTS];
  logic [DATA_W-1:0] data_q  [SLOTS];
  logic [TAG_W-1:0]  order_q [SLOTS];   // slot numbers in request order
  logic [TAG_W-1:0]  rd_ptr, wr_ptr;    // oldest entry, next free entry

  function automatic logic [TAG_W-1:0] incr(logic [TAG_W-1:0] p);
    return (p == TAG_W'(SLOTS - 1)) ? '0 : p + 1'b1;
  endfunction

  // Lowest free slot (priority encoder).
  logic [TAG_W-1:0] free_slot;
  always_comb begin
    free_slot = '0;
    for (int i = SLOTS - 1; i >= 0; i--)
      if (!busy[i]) free_slot = TAG_W'(i);
  end

  assign req_ready  = ~&busy;
  assign mreq_valid = req_valid && req_ready;
  assign mreq_tag   = free_slot;

  // The queue holds exactly the busy slots, so the head is valid whenever any slot is busy.
  logic [TAG_W-1:0] head;
  assign head      = order_q[rd_ptr];
  assign rsp_valid = (|busy) && done[head];
  assign rsp_id    = id_q[head];
  assign rsp_data  = data_q[head];

  logic accept, deliver;
  assign accept  = req_valid && req_ready;
  assign deliver = rsp_valid && rsp_ready;

  // Slot state. A request, an answer and a delivery in the same cycle touch three different slots.
  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      busy   <= '0;
      done   <= '0;
      rd_ptr <= '0;
      wr_ptr <= '0;
    end else begin
      if (accept) begin
        busy[free_slot] <= 1'b1;
        done[free_slot] <= 1'b0;
        wr_ptr          <= incr(wr_ptr);
      end
      if (mrsp_valid) done[mrsp_tag] <= 1'b1;
      if (deliver) begin
        busy[head] <= 1'b0;
        rd_ptr     <= incr(rd_ptr);
      end
    end
  end

  // Payload storage needs no reset: it is only read for busy slots.
  always_ff @(posedge clk) begin
    if (accept) begin
      id_q[free_slot]  <= req_id;
      order_q[wr_ptr]  <= free_slot;
    end
    if (mrsp_valid) data_q[mrsp_tag] <= mrsp_data;
  end
endmodule
