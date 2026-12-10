// Mutant (bank validation): the age matrix is read the wrong way round, so a response waits for the
// younger same-ID requests instead of the older ones, and the youngest of an ID goes first.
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
  logic [SLOTS-1:0]  busy, done;
  logic [SLOTS-1:0]  older [SLOTS];     // older[i][j]: slot i's request was accepted before slot j's
  logic [ID_W-1:0]   id_q   [SLOTS];
  logic [DATA_W-1:0] data_q [SLOTS];

  logic [TAG_W-1:0] free_slot;
  always_comb begin
    free_slot = '0;
    for (int i = SLOTS - 1; i >= 0; i--)
      if (!busy[i]) free_slot = TAG_W'(i);
  end

  assign req_ready  = ~&busy;
  assign mreq_valid = req_valid && req_ready;
  assign mreq_tag   = free_slot;

  // A slot may go when its answer is in and no older busy slot has the same ID.
  logic [SLOTS-1:0] blocked, ok;
  logic [TAG_W-1:0] pick;
  always_comb begin
    pick = '0;
    for (int i = SLOTS - 1; i >= 0; i--) begin
      blocked[i] = 1'b0;
      for (int j = 0; j < SLOTS; j++)
        if (j != i && busy[j] && id_q[j] == id_q[i] && older[i][j]) blocked[i] = 1'b1;
      ok[i] = busy[i] && done[i] && !blocked[i];
      if (ok[i]) pick = TAG_W'(i);
    end
  end

  logic             held;
  logic [TAG_W-1:0] held_slot, sel;
  assign sel       = held ? held_slot : pick;
  assign rsp_valid = held || (|ok);
  assign rsp_id    = id_q[sel];
  assign rsp_data  = data_q[sel];

  logic accept, deliver;
  assign accept  = req_valid && req_ready;
  assign deliver = rsp_valid && rsp_ready;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      busy      <= '0;
      done      <= '0;
      held      <= 1'b0;
      held_slot <= '0;
      for (int i = 0; i < SLOTS; i++) older[i] <= '0;
    end else begin
      held      <= rsp_valid && !rsp_ready;
      held_slot <= sel;
      if (accept) begin
        busy[free_slot]  <= 1'b1;
        done[free_slot]  <= 1'b0;
        older[free_slot] <= '0;                       // the new request is younger than all
        for (int j = 0; j < SLOTS; j++)
          if (j != int'(free_slot)) older[j][free_slot] <= 1'b1;
      end
      if (mrsp_valid) done[mrsp_tag] <= 1'b1;
      if (deliver) busy[sel] <= 1'b0;
    end
  end

  always_ff @(posedge clk) begin
    if (accept) id_q[free_slot] <= req_id;
    if (mrsp_valid) data_q[mrsp_tag] <= mrsp_data;
  end
endmodule
