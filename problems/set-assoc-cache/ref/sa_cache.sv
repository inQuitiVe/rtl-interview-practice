// Reference solution (bank validation only; never shown to the user).
// The lookup runs in the cycle a request is accepted (req_ready = 1 only in IDLE). A hit, or a write
// miss with no dirty victim, finishes at that edge. Other misses go through WB (write the dirty
// victim back), FILL (send the read) and WAIT (read data), then install the line and respond.
// Recency: each way of a set has an age, and the ages of a set are always a permutation of
// 0..WAYS-1 (0 = most recently used). Using a way sets its age to 0 and ages every way that was
// younger by one. Invalid ways keep ages too, but a new line takes an invalid way first, so once
// the set is full the oldest age always marks the least recently used line.
module sa_cache #(
  parameter int ADDR_W = 8,
  parameter int DATA_W = 8,
  parameter int SETS   = 4,
  parameter int WAYS   = 2
) (
  input  logic              clk,
  input  logic              rst_n,
  // core side
  input  logic              req_valid,
  output logic              req_ready,
  input  logic              req_write,
  input  logic [ADDR_W-1:0] req_addr,
  input  logic [DATA_W-1:0] req_wdata,
  output logic              resp_valid,
  output logic [DATA_W-1:0] resp_rdata,
  // memory side
  output logic              mem_req_valid,
  input  logic              mem_req_ready,
  output logic              mem_req_write,
  output logic [ADDR_W-1:0] mem_req_addr,
  output logic [DATA_W-1:0] mem_req_wdata,
  input  logic              mem_resp_valid,
  input  logic [DATA_W-1:0] mem_resp_rdata
);
  localparam int IDX_W = $clog2(SETS);
  localparam int TAG_W = ADDR_W - IDX_W;
  localparam int WAY_W = $clog2(WAYS);

  typedef enum logic [1:0] {IDLE, WB, FILL, WAIT} state_t;

  // Line storage, per set and way.
  logic [WAYS-1:0]   valid [SETS];
  logic [WAYS-1:0]   dirty [SETS];
  logic [WAY_W-1:0]  age   [SETS][WAYS];
  logic [TAG_W-1:0]  tags  [SETS][WAYS];
  logic [DATA_W-1:0] data  [SETS][WAYS];

  // The request being served, latched when it is accepted.
  state_t            state, state_d;
  logic              write_q;
  logic [IDX_W-1:0]  idx_q;
  logic [TAG_W-1:0]  tag_q;
  logic [DATA_W-1:0] wdata_q;
  logic [WAY_W-1:0]  way_q;  // the way the new line goes to (the victim's way)

  // Lookup of the incoming request.
  logic [IDX_W-1:0]  in_idx;
  logic [TAG_W-1:0]  in_tag;
  logic              hit, has_free;
  logic [WAY_W-1:0]  hit_way, free_way, lru_way, vict_way;
  logic              vict_dirty;

  assign in_idx = req_addr[IDX_W-1:0];
  assign in_tag = req_addr[ADDR_W-1:IDX_W];

  always_comb begin
    hit      = 1'b0;
    hit_way  = '0;
    has_free = 1'b0;
    free_way = '0;
    lru_way  = '0;
    for (int w = WAYS - 1; w >= 0; w--) begin  // downwards, so the lowest free way wins
      if (valid[in_idx][w] && tags[in_idx][w] == in_tag) begin
        hit     = 1'b1;
        hit_way = WAY_W'(w);
      end
      if (!valid[in_idx][w]) begin
        has_free = 1'b1;
        free_way = WAY_W'(w);
      end
      if (age[in_idx][w] == WAY_W'(WAYS - 1)) lru_way = WAY_W'(w);
    end
    vict_way   = has_free ? free_way : lru_way;
    vict_dirty = !has_free && dirty[in_idx][lru_way];
  end

  // At most one line is written per cycle; the same way is then made the most recently used.
  logic              upd, done;
  logic [IDX_W-1:0]  upd_idx;
  logic [WAY_W-1:0]  upd_way;
  logic [TAG_W-1:0]  upd_tag;
  logic [DATA_W-1:0] upd_data, done_rdata;
  logic              upd_dirty, touch;

  always_comb begin
    state_d    = state;
    upd        = 1'b0;
    touch      = 1'b0;
    done       = 1'b0;
    upd_idx    = idx_q;
    upd_way    = way_q;
    upd_tag    = tag_q;
    upd_data   = wdata_q;
    upd_dirty  = 1'b1;
    done_rdata = '0;
    case (state)
      IDLE: if (req_valid) begin
        upd_idx  = in_idx;
        upd_tag  = in_tag;
        upd_data = req_wdata;
        if (hit) begin
          upd_way    = hit_way;
          upd        = req_write;
          touch      = 1'b1;
          done       = 1'b1;
          done_rdata = data[in_idx][hit_way];
        end else begin
          upd_way = vict_way;
          if (vict_dirty) state_d = WB;
          else if (!req_write) state_d = FILL;
          else begin  // write miss, nothing to write back: install now
            upd   = 1'b1;
            touch = 1'b1;
            done  = 1'b1;
          end
        end
      end
      WB: if (mem_req_ready) begin
        if (!write_q) state_d = FILL;
        else begin
          upd     = 1'b1;
          touch   = 1'b1;
          done    = 1'b1;
          state_d = IDLE;
        end
      end
      FILL: if (mem_req_ready) state_d = WAIT;
      WAIT: if (mem_resp_valid) begin
        upd        = 1'b1;
        touch      = 1'b1;
        done       = 1'b1;
        upd_data   = mem_resp_rdata;
        upd_dirty  = 1'b0;
        done_rdata = mem_resp_rdata;
        state_d    = IDLE;
      end
      default: state_d = IDLE;
    endcase
  end

  assign req_ready     = (state == IDLE);
  assign mem_req_valid = (state == WB) || (state == FILL);
  assign mem_req_write = (state == WB);
  assign mem_req_addr  = (state == WB) ? {tags[idx_q][way_q], idx_q} : {tag_q, idx_q};
  assign mem_req_wdata = data[idx_q][way_q];

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      state      <= IDLE;
      resp_valid <= 1'b0;
      for (int s = 0; s < SETS; s++) begin
        valid[s] <= '0;
        dirty[s] <= '0;
        for (int w = 0; w < WAYS; w++) age[s][w] <= WAY_W'(w);
      end
    end else begin
      state      <= state_d;
      resp_valid <= done;
      if (upd) begin
        valid[upd_idx][upd_way] <= 1'b1;
        dirty[upd_idx][upd_way] <= upd_dirty;
      end
      if (touch) begin
        for (int w = 0; w < WAYS; w++)
          if (age[upd_idx][w] < age[upd_idx][upd_way]) age[upd_idx][w] <= age[upd_idx][w] + 1'b1;
        age[upd_idx][upd_way] <= '0;
      end
    end
  end

  // Storage and latches that need no reset.
  always_ff @(posedge clk) begin
    if (done) resp_rdata <= done_rdata;
    if (state == IDLE && req_valid) begin
      write_q <= req_write;
      idx_q   <= in_idx;
      tag_q   <= in_tag;
      wdata_q <= req_wdata;
      way_q   <= hit ? hit_way : vict_way;
    end
    if (upd) begin
      tags[upd_idx][upd_way] <= upd_tag;
      data[upd_idx][upd_way] <= upd_data;
    end
  end
endmodule
