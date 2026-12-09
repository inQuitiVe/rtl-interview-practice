// Mutant (bank validation): on a colliding index only the allocation is applied, so entries older than the freed one wrongly get one older.
module age_tracker_si #(
  parameter int DEPTH = 16,
  parameter int WIDTH = $clog2(DEPTH)
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             alloc_valid,
  input  logic [WIDTH-1:0] alloc_idx,
  input  logic             dealloc_valid,
  input  logic [WIDTH-1:0] dealloc_idx,
  output logic [WIDTH-1:0] age [0:DEPTH-1]
);
  localparam logic [WIDTH-1:0] INVALID_AGE = WIDTH'(DEPTH - 1);

  logic [DEPTH-1:0] valid;
  logic [WIDTH-1:0] freed_age;

  logic collide;
  logic dealloc_eff;
  assign collide = alloc_valid && dealloc_valid && alloc_idx == dealloc_idx;
  assign dealloc_eff = dealloc_valid && !collide;
  assign freed_age = age[dealloc_idx];

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      valid <= '0;
      for (int i = 0; i < DEPTH; i++) age[i] <= INVALID_AGE;
    end else begin
      for (int i = 0; i < DEPTH; i++) begin
        if (alloc_valid && i == int'(alloc_idx)) begin
          valid[i] <= 1'b1;
          age[i]   <= '0;
        end else if (dealloc_eff && i == int'(dealloc_idx)) begin
          valid[i] <= 1'b0;
          age[i]   <= INVALID_AGE;
        end else if (valid[i]) begin
          if (alloc_valid && !(dealloc_eff && age[i] > freed_age))
            age[i] <= age[i] + 1'b1;
          else if (!alloc_valid && dealloc_eff && age[i] > freed_age)
            age[i] <= age[i] - 1'b1;
        end
      end
    end
  end
endmodule
