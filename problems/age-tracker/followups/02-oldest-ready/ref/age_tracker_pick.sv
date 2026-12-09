// Reference solution (bank validation only; never shown to the user).
// The age bookkeeping is the same as in age_tracker. The pick scans all entries and keeps the
// valid ready entry with the largest age.
module age_tracker_pick #(
  parameter int DEPTH = 16,
  parameter int WIDTH = $clog2(DEPTH)
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             alloc_valid,
  input  logic [WIDTH-1:0] alloc_idx,
  input  logic             dealloc_valid,
  input  logic [WIDTH-1:0] dealloc_idx,
  output logic [WIDTH-1:0] age [0:DEPTH-1],
  input  logic [DEPTH-1:0] ready,
  output logic             pick_valid,
  output logic [WIDTH-1:0] pick_idx
);
  localparam logic [WIDTH-1:0] INVALID_AGE = WIDTH'(DEPTH - 1);

  logic [DEPTH-1:0] valid;
  logic [WIDTH-1:0] freed_age;

  assign freed_age = age[dealloc_idx];

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      valid <= '0;
      for (int i = 0; i < DEPTH; i++) age[i] <= INVALID_AGE;
    end else begin
      for (int i = 0; i < DEPTH; i++) begin
        if (dealloc_valid && i == int'(dealloc_idx)) begin
          valid[i] <= 1'b0;
          age[i]   <= INVALID_AGE;
        end else if (alloc_valid && i == int'(alloc_idx)) begin
          valid[i] <= 1'b1;
          age[i]   <= '0;
        end else if (valid[i]) begin
          if (alloc_valid && !(dealloc_valid && age[i] > freed_age))
            age[i] <= age[i] + 1'b1;
          else if (!alloc_valid && dealloc_valid && age[i] > freed_age)
            age[i] <= age[i] - 1'b1;
        end
      end
    end
  end

  always_comb begin
    pick_valid = 1'b0;
    pick_idx   = '0;
    for (int i = 0; i < DEPTH; i++) begin
      if (valid[i] && ready[i] && (!pick_valid || age[i] > age[pick_idx])) begin
        pick_valid = 1'b1;
        pick_idx   = WIDTH'(i);
      end
    end
  end
endmodule
