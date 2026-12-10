// Mutant (bank validation): the response is shown from output registers, but the data register
// is loaded every cycle instead of only when a new response is loaded, so rsp_data changes while
// a response waits for rsp_ready.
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
  logic [ID_W-1:0]   id_q    [SLOTS];
  logic [DATA_W-1:0] data_q  [SLOTS];
  logic [TAG_W-1:0]  order_q [SLOTS];
  logic [TAG_W-1:0]  rd_ptr, wr_ptr;
  logic [TAG_W:0]    count;             // busy slots = queue entries

  function automatic logic [TAG_W-1:0] incr(logic [TAG_W-1:0] p);
    return (p == TAG_W'(SLOTS - 1)) ? '0 : p + 1'b1;
  endfunction

  logic [TAG_W-1:0] free_slot;
  always_comb begin
    free_slot = '0;
    for (int i = 0; i < SLOTS; i++)
      if (!busy[i]) free_slot = TAG_W'(i);
  end

  assign req_ready  = (count != (TAG_W + 1)'(SLOTS));
  assign mreq_valid = req_valid && req_ready;
  assign mreq_tag   = free_slot;

  // Output registers hold the queue entry at rd_ptr while out_v is 1.
  logic              out_v;
  logic [ID_W-1:0]   out_id;
  logic [DATA_W-1:0] out_data;
  assign rsp_valid = out_v;
  assign rsp_id    = out_id;
  assign rsp_data  = out_data;

  logic [TAG_W-1:0] cand_ptr, cand;
  logic             cand_ok, load, accept, deliver;
  assign cand_ptr = out_v ? incr(rd_ptr) : rd_ptr;
  assign cand     = order_q[cand_ptr];
  assign cand_ok  = (count > (TAG_W + 1)'(out_v)) && done[cand];
  assign deliver  = out_v && rsp_ready;
  assign load     = cand_ok && (!out_v || rsp_ready);
  assign accept   = req_valid && req_ready;

  always_ff @(posedge clk) begin
    if (!rst_n) begin
      busy   <= '0;
      done   <= '0;
      rd_ptr <= '0;
      wr_ptr <= '0;
      count  <= '0;
      out_v  <= 1'b0;
    end else begin
      if (accept) begin
        busy[free_slot] <= 1'b1;
        done[free_slot] <= 1'b0;
        wr_ptr          <= incr(wr_ptr);
      end
      if (mrsp_valid) done[mrsp_tag] <= 1'b1;
      if (deliver) begin
        busy[order_q[rd_ptr]] <= 1'b0;
        rd_ptr                <= incr(rd_ptr);
      end
      count <= count + (TAG_W + 1)'(accept) - (TAG_W + 1)'(deliver);
      if (load) out_v <= 1'b1;
      else if (deliver) out_v <= 1'b0;
    end
  end

  always_ff @(posedge clk) begin
    if (accept) begin
      id_q[free_slot] <= req_id;
      order_q[wr_ptr] <= free_slot;
    end
    if (mrsp_valid) data_q[mrsp_tag] <= mrsp_data;
  end

  // Output payload: out_valid qualifies it, so only the ID is loaded under load.
  always_ff @(posedge clk) begin
    if (load) out_id <= id_q[cand];
    out_data <= data_q[cand];
  end
endmodule
