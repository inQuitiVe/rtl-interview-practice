// Reference solution (bank validation only; never shown to the user).
// Three registers: an interval timer that ticks once every T_REFI edges, a signed owed count
// (range -MAX_AHEAD .. MAX_OWED), and a down-counter of blocked cycles left after a REF.
// A REF at edge n loads T_RFC - 1, so the counter reads 0 again in the cycle before edge
// n + T_RFC, when the next REF may go out (with T_RFC = 1 it never leaves 0).
// The outputs are decoded from these registers, and ref_go also from busy in the same cycle.
module refresh_ctrl #(
  parameter int T_REFI    = 20,
  parameter int T_RFC     = 6,
  parameter int MAX_OWED  = 8,
  parameter int MAX_AHEAD = 8
) (
  input  logic clk,
  input  logic rst_n,
  input  logic busy,
  output logic ref_go,
  output logic ref_urgent,
  output logic blocked
);
  // The owed count is signed; OW bits cover -2^(OW-1) .. 2^(OW-1)-1, which holds both limits.
  localparam int OWED_ABS = (MAX_OWED > MAX_AHEAD) ? MAX_OWED : MAX_AHEAD;
  localparam int OW       = $clog2(OWED_ABS + 1) + 1;
  localparam int TW       = $clog2(T_REFI);       // timer holds 0 .. T_REFI-1 (T_REFI >= 2)
  localparam int BW       = (T_RFC > 1) ? $clog2(T_RFC) : 1;  // blocked counter holds 0 .. T_RFC-1

  localparam logic signed [OW-1:0] OWED_HI = OW'(MAX_OWED);
  localparam logic signed [OW-1:0] OWED_LO = OW'(-MAX_AHEAD);
  localparam logic [TW-1:0]        TIMER_LAST = TW'(T_REFI - 1);
  localparam logic [BW-1:0]        BLK_LOAD   = BW'(T_RFC - 1);
  localparam logic signed [OW-1:0] OWED_ONE   = OW'(1);

  logic [TW-1:0]        timer;
  logic signed [OW-1:0] owed;
  logic [BW-1:0]        blk_left;

  logic tick;
  assign tick = (timer == TIMER_LAST);  // a refresh becomes due at the coming edge

  assign blocked    = (blk_left != '0);
  assign ref_urgent = (owed >= OWED_HI);
  assign ref_go     = !blocked && (ref_urgent || (!busy && (owed > OWED_LO)));

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      timer    <= '0;
      owed     <= '0;
      blk_left <= '0;
    end else begin
      timer <= tick ? '0 : timer + 1'b1;

      // A due refresh and a REF at the same edge cancel out; neither is lost.
      case ({tick, ref_go})
        2'b10:   owed <= owed + OWED_ONE;
        2'b01:   owed <= owed - OWED_ONE;
        default: owed <= owed;
      endcase

      if (ref_go)               blk_left <= BLK_LOAD;
      else if (blk_left != '0)  blk_left <= blk_left - 1'b1;
    end
  end
endmodule
