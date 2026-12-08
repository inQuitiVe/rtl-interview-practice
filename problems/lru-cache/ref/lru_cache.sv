// Reference solution (bank validation only; never shown to the user).
// Each valid entry has an age: 0 is the most recently used, and a full cache holds ages
// 0..WAYS-1. Using an entry sets its age to 0 and ages every valid entry that was younger.
module lru_cache #(
  parameter int WAYS  = 4,
  parameter int KEY_W = 8,
  parameter int VAL_W = 8
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             req_valid,
  input  logic             req_write,
  input  logic [KEY_W-1:0] req_key,
  input  logic [VAL_W-1:0] req_wdata,
  output logic             resp_valid,
  output logic             resp_hit,
  output logic [VAL_W-1:0] resp_rdata
);
  localparam int AGE_W = $clog2(WAYS) + 1;  // room for the value WAYS

  logic [WAYS-1:0]  valid;
  logic [KEY_W-1:0] keys [WAYS];
  logic [VAL_W-1:0] vals [WAYS];
  logic [AGE_W-1:0] age  [WAYS];

  logic             hit;
  int               hit_way, free_way, lru_way, sel;
  logic [AGE_W-1:0] sel_age;  // age of the entry being used; WAYS for an empty slot

  always_comb begin
    hit      = 1'b0;
    hit_way  = 0;
    free_way = -1;
    lru_way  = 0;
    for (int i = 0; i < WAYS; i++) begin
      if (valid[i] && keys[i] == req_key) begin
        hit     = 1'b1;
        hit_way = i;
      end
      if (!valid[i] && free_way < 0) free_way = i;
      if (valid[i] && age[i] == AGE_W'(WAYS - 1)) lru_way = i;
    end
    sel     = hit ? hit_way : (free_way >= 0 ? free_way : lru_way);
    sel_age = valid[sel] ? age[sel] : AGE_W'(WAYS);
  end

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      valid      <= '0;
      resp_valid <= 1'b0;
      resp_hit   <= 1'b0;
      resp_rdata <= '0;
      for (int i = 0; i < WAYS; i++) begin
        keys[i] <= '0;
        vals[i] <= '0;
        age[i]  <= '0;
      end
    end else begin
      resp_valid <= req_valid;
      resp_hit   <= req_valid && hit;
      resp_rdata <= vals[hit_way];
      if (req_valid && req_write) begin
        valid[sel] <= 1'b1;
        keys[sel]  <= req_key;
        vals[sel]  <= req_wdata;
      end
      if (req_valid && (hit || req_write)) begin
        for (int i = 0; i < WAYS; i++)
          if (valid[i] && i != sel && age[i] < sel_age) age[i] <= age[i] + 1'b1;
        age[sel] <= '0;
      end
    end
  end
endmodule
