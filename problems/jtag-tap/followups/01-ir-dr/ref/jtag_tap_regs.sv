// Reference solution (bank validation only; never shown to the user).
// The TAP state machine from jtag_tap, plus the IR, IDCODE and BYPASS registers. Registers capture,
// shift and update at rising edges of tck; tdo and tdo_en are registered at falling edges.
module jtag_tap_regs #(
  parameter logic [31:0] IDCODE_VALUE = 32'h1234_5679
) (
  input  logic       tck,
  input  logic       trst_n,
  input  logic       tms,
  input  logic       tdi,
  output logic       tdo,
  output logic       tdo_en,
  output logic [3:0] state,
  output logic [3:0] ir
);
  typedef enum logic [3:0] {
    TEST_LOGIC_RESET = 4'd0,
    RUN_TEST_IDLE    = 4'd1,
    SELECT_DR_SCAN   = 4'd2,
    CAPTURE_DR       = 4'd3,
    SHIFT_DR         = 4'd4,
    EXIT1_DR         = 4'd5,
    PAUSE_DR         = 4'd6,
    EXIT2_DR         = 4'd7,
    UPDATE_DR        = 4'd8,
    SELECT_IR_SCAN   = 4'd9,
    CAPTURE_IR       = 4'd10,
    SHIFT_IR         = 4'd11,
    EXIT1_IR         = 4'd12,
    PAUSE_IR         = 4'd13,
    EXIT2_IR         = 4'd14,
    UPDATE_IR        = 4'd15
  } tap_state_t;

  localparam logic [3:0] IR_IDCODE  = 4'b0001;
  localparam logic [3:0] IR_CAPTURE = 4'b0001;

  tap_state_t cur, nxt;

  always_comb begin
    unique case (cur)
      TEST_LOGIC_RESET: nxt = tms ? TEST_LOGIC_RESET : RUN_TEST_IDLE;
      RUN_TEST_IDLE:    nxt = tms ? SELECT_DR_SCAN   : RUN_TEST_IDLE;
      SELECT_DR_SCAN:   nxt = tms ? SELECT_IR_SCAN   : CAPTURE_DR;
      CAPTURE_DR:       nxt = tms ? EXIT1_DR         : SHIFT_DR;
      SHIFT_DR:         nxt = tms ? EXIT1_DR         : SHIFT_DR;
      EXIT1_DR:         nxt = tms ? UPDATE_DR        : PAUSE_DR;
      PAUSE_DR:         nxt = tms ? EXIT2_DR         : PAUSE_DR;
      EXIT2_DR:         nxt = tms ? UPDATE_DR        : SHIFT_DR;
      UPDATE_DR:        nxt = tms ? SELECT_DR_SCAN   : RUN_TEST_IDLE;
      SELECT_IR_SCAN:   nxt = tms ? TEST_LOGIC_RESET : CAPTURE_IR;
      CAPTURE_IR:       nxt = tms ? EXIT1_IR         : SHIFT_IR;
      SHIFT_IR:         nxt = tms ? EXIT1_IR         : SHIFT_IR;
      EXIT1_IR:         nxt = tms ? UPDATE_IR        : PAUSE_IR;
      PAUSE_IR:         nxt = tms ? EXIT2_IR         : PAUSE_IR;
      EXIT2_IR:         nxt = tms ? UPDATE_IR        : SHIFT_IR;
      UPDATE_IR:        nxt = tms ? SELECT_DR_SCAN   : RUN_TEST_IDLE;
    endcase
  end

  always_ff @(posedge tck or negedge trst_n) begin
    if (!trst_n) cur <= TEST_LOGIC_RESET;
    else         cur <= nxt;
  end

  assign state = cur;

  // Instruction register. Entering TEST_LOGIC_RESET loads IDCODE at the same edge, so ir is IDCODE
  // whenever the state is TEST_LOGIC_RESET (UPDATE_IR never goes straight to TEST_LOGIC_RESET).
  logic [3:0] ir_sr;

  always_ff @(posedge tck or negedge trst_n) begin
    if (!trst_n)                      ir <= IR_IDCODE;
    else if (nxt == TEST_LOGIC_RESET) ir <= IR_IDCODE;
    else if (cur == UPDATE_IR)        ir <= ir_sr;
  end

  always_ff @(posedge tck or negedge trst_n) begin
    if (!trst_n)                ir_sr <= IR_CAPTURE;
    else if (cur == CAPTURE_IR) ir_sr <= IR_CAPTURE;
    else if (cur == SHIFT_IR)   ir_sr <= {tdi, ir_sr[3:1]};
  end

  // Data registers: IDCODE when ir is IDCODE, BYPASS for every other instruction.
  logic        sel_idcode;
  logic [31:0] idcode_sr;
  logic        bypass_sr;

  assign sel_idcode = (ir == IR_IDCODE);

  always_ff @(posedge tck or negedge trst_n) begin
    if (!trst_n) begin
      idcode_sr <= IDCODE_VALUE;
      bypass_sr <= 1'b0;
    end else if (cur == CAPTURE_DR) begin
      if (sel_idcode) idcode_sr <= IDCODE_VALUE;
      else            bypass_sr <= 1'b0;
    end else if (cur == SHIFT_DR) begin
      if (sel_idcode) idcode_sr <= {tdi, idcode_sr[31:1]};
      else            bypass_sr <= tdi;
    end
  end

  // Output stage: changes only at falling edges of tck, half a period before the next chip samples it.
  always_ff @(negedge tck or negedge trst_n) begin
    if (!trst_n) begin
      tdo_en <= 1'b0;
      tdo    <= 1'b0;
    end else begin
      tdo_en <= (cur == SHIFT_IR) || (cur == SHIFT_DR);
      if (cur == SHIFT_IR) tdo <= ir_sr[0];
      else                 tdo <= sel_idcode ? idcode_sr[0] : bypass_sr;
    end
  end
endmodule
