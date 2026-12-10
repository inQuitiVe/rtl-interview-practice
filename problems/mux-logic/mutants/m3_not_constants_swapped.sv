// Mutant: NOT has its two constants swapped, so it is a buffer. XOR here builds its own NOT b
// (five instances in all), so only y_not is wrong.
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
  logic not_b;

  mux2 u_not (.a(1'b0), .b(1'b1), .s(a), .y(y_not));
  mux2 u_and (.a(1'b0), .b(b), .s(a), .y(y_and));
  mux2 u_or (.a(b), .b(1'b1), .s(a), .y(y_or));
  mux2 u_not_b (.a(1'b1), .b(1'b0), .s(b), .y(not_b));
  mux2 u_xor (.a(b), .b(not_b), .s(a), .y(y_xor));
endmodule
