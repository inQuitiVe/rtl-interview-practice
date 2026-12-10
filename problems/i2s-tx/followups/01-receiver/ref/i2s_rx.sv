// Reference solution (bank validation only; never shown to the user).
// bclk, ws and sd each pass through a two-flip-flop synchronizer of the same depth, so the synchronized
// ws and sd line up with the synchronized bclk. A third flip-flop on bclk finds its rising edges; at each
// one the synchronized sd is shifted in. The slot in which ws changes carries the LSB of the channel
// that just ended, so at a ws rise the shift register plus that bit is the left sample, and at a ws fall
// it is the right sample. A frame counts only from the first ws fall seen after reset.
module i2s_rx #(
  parameter int WIDTH = 16
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             bclk,
  input  logic             ws,
  input  logic             sd,
  output logic             out_valid,
  output logic [WIDTH-1:0] out_left,
  output logic [WIDTH-1:0] out_right
);
  logic [2:0]       bclk_s;   // [0], [1]: synchronizer; [2]: its value one cycle earlier
  logic [1:0]       ws_s, sd_s;
  logic             rise;     // the synchronized bclk has just risen: sample this slot
  logic             ws_now, sd_now;
  logic [WIDTH-1:0] word;     // the channel just completed, if ws changes in this slot

  logic             have_ws;  // a slot has been sampled since reset
  logic             ws_last;  // ws in that slot
  logic             aligned;  // a ws fall has been seen: the frame in progress counts
  logic [WIDTH-2:0] shreg;    // the last WIDTH-1 bits sampled, newest at the bottom
  logic [WIDTH-1:0] left;     // the left sample of the frame in progress

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      bclk_s <= '0;
      ws_s   <= '0;
      sd_s   <= '0;
    end else begin
      bclk_s <= {bclk_s[1:0], bclk};
      ws_s   <= {ws_s[0], ws};
      sd_s   <= {sd_s[0], sd};
    end
  end

  assign rise   = bclk_s[1] && !bclk_s[2];
  assign ws_now = ws_s[1];
  assign sd_now = sd_s[1];
  assign word   = {shreg, sd_now};

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      have_ws   <= 1'b0;
      ws_last   <= 1'b0;
      aligned   <= 1'b0;
      out_valid <= 1'b0;
    end else begin
      out_valid <= 1'b0;
      if (rise) begin
        have_ws <= 1'b1;
        ws_last <= ws_now;
        if (have_ws && ws_last && !ws_now) begin  // ws fell: the frame in progress is complete
          out_valid <= aligned;
          aligned   <= 1'b1;
        end
      end
    end
  end

  // Data registers need no reset: they are only read while out_valid is 1, which needs a full frame.
  always_ff @(posedge clk) begin
    if (rise) begin
      shreg <= word[WIDTH-2:0];
      if (have_ws && !ws_last && ws_now) left <= word;  // ws rose: the left sample is complete
      if (have_ws && ws_last && !ws_now) begin
        out_left  <= left;
        out_right <= word;
      end
    end
  end
endmodule
