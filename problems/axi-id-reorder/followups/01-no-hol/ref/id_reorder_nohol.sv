// Reference: ID ordering buffer without head-of-line blocking.
// Each slot keeps one bit per other slot: "that slot holds an older request with my ID that is not
// delivered yet". The bits are set when the request is accepted and cleared as those older requests
// are delivered. A slot whose answer is in and whose bits are all clear is deliverable. The lowest
// deliverable slot is shown, and a shown response is held until upstream takes it.
module id_reorder_nohol #(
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
  logic [SLOTS-1:0]  wait_on [SLOTS];   // wait_on[i][j]: slot j is an older undelivered request with i's ID
  logic [ID_W-1:0]   id_q    [SLOTS];
  logic [DATA_W-1:0] data_q  [SLOTS];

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

  // Deliverable slots, and the lowest one of them.
  logic [SLOTS-1:0] deliverable;
  logic [TAG_W-1:0] pick;
  always_comb begin
    pick = '0;
    for (int i = SLOTS - 1; i >= 0; i--) begin
      deliverable[i] = busy[i] && done[i] && !(|wait_on[i]);
      if (deliverable[i]) pick = TAG_W'(i);
    end
  end

  // A response that was shown and not taken stays selected.
  logic             held;
  logic [TAG_W-1:0] held_slot, sel;
  assign sel       = held ? held_slot : pick;
  assign rsp_valid = held || (|deliverable);
  assign rsp_id    = id_q[sel];
  assign rsp_data  = data_q[sel];

  logic             accept, deliver;
  logic [SLOTS-1:0] gone;               // the slot delivered at this edge, one-hot
  logic [SLOTS-1:0] same_id;            // busy slots with the incoming request's ID
  assign accept  = req_valid && req_ready;
  assign deliver = rsp_valid && rsp_ready;
  assign gone    = deliver ? (SLOTS'(1) << sel) : '0;
  always_comb
    for (int j = 0; j < SLOTS; j++) same_id[j] = busy[j] && (id_q[j] == req_id);

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      busy      <= '0;
      done      <= '0;
      held      <= 1'b0;
      held_slot <= '0;
      for (int i = 0; i < SLOTS; i++) wait_on[i] <= '0;
    end else begin
      held      <= rsp_valid && !rsp_ready;
      held_slot <= sel;
      for (int i = 0; i < SLOTS; i++) wait_on[i] <= wait_on[i] & ~gone;
      if (accept) begin
        busy[free_slot]    <= 1'b1;
        done[free_slot]    <= 1'b0;
        wait_on[free_slot] <= same_id & ~gone;
      end
      if (mrsp_valid) done[mrsp_tag] <= 1'b1;
      if (deliver) busy[sel] <= 1'b0;
    end
  end

  // Payload storage needs no reset: it is only read for busy slots.
  always_ff @(posedge clk) begin
    if (accept) id_q[free_slot] <= req_id;
    if (mrsp_valid) data_q[mrsp_tag] <= mrsp_data;
  end
endmodule
