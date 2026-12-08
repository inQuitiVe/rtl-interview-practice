// Reference solution (bank validation only; never shown to the user).
// Toggle (two-phase) handshake: the source toggles req and holds the word; the destination
// synchronizes req, captures the held word, and returns the toggle as ack.
module cdc_handshake #(
  parameter int WIDTH = 8
) (
  input  logic             src_clk,
  input  logic             src_rst_n,
  input  logic             src_valid,
  input  logic [WIDTH-1:0] src_data,
  output logic             src_ready,
  input  logic             dst_clk,
  input  logic             dst_rst_n,
  output logic             dst_valid,
  output logic [WIDTH-1:0] dst_data
);
  // source domain
  logic             req_tgl;
  logic [WIDTH-1:0] data_q;
  logic             ack_s1, ack_s2;
  // destination domain
  logic             req_d1, req_d2, ack_tgl;

  assign src_ready = (req_tgl == ack_s2);

  always_ff @(posedge src_clk or negedge src_rst_n) begin
    if (!src_rst_n) begin
      req_tgl <= 1'b0;
      data_q  <= '0;
      ack_s1  <= 1'b0;
      ack_s2  <= 1'b0;
    end else begin
      ack_s1 <= ack_tgl;
      ack_s2 <= ack_s1;
      if (src_valid && src_ready) begin
        data_q  <= src_data;
        req_tgl <= ~req_tgl;
      end
    end
  end

  always_ff @(posedge dst_clk or negedge dst_rst_n) begin
    if (!dst_rst_n) begin
      req_d1    <= 1'b0;
      req_d2    <= 1'b0;
      ack_tgl   <= 1'b0;
      dst_valid <= 1'b0;
      dst_data  <= '0;
    end else begin
      req_d1    <= req_tgl;
      req_d2    <= req_d1;
      dst_valid <= 1'b0;
      if (req_d2 != ack_tgl) begin
        dst_valid <= 1'b1;
        dst_data  <= data_q;
        ack_tgl   <= req_d2;
      end
    end
  end
endmodule
