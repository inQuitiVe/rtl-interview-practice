// Mutant: OR keeps b on the data input picked when a = 1 and puts the 1 on the other one,
// so it computes a ? b : 1, which is (NOT a) OR b.
module mux2 (
  input  logic a,
  input  logic b,
  input  logic s,
  output logic y
);
  assign y = s ? b : a;
endmodule

module mux_gates (
  input  logic a,
  input  logic b,
  output logic y_not,  // NOT a
  output logic y_and,  // a AND b
  output logic y_or,   // a OR b
  output logic y_xor   // a XOR b
);
  mux2 u_not (.a(1'b1), .b(1'b0), .s(a), .y(y_not));
  mux2 u_and (.a(1'b0), .b(b), .s(a), .y(y_and));
  mux2 u_or (.a(1'b1), .b(b), .s(a), .y(y_or));
  mux2 u_xor (.a(a), .b(y_not), .s(b), .y(y_xor));
endmodule
