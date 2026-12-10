// Reference solution (bank validation only; never shown to the user).
// A mux computes y = s ? b : a. With one input on the select, the two data inputs are what the
// output must be when that input is 0 and when it is 1, so constants and the other input fill them.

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
  // NOT a: 1 when a = 0, 0 when a = 1.
  mux2 u_not (.a(1'b1), .b(1'b0), .s(a), .y(y_not));

  // a AND b: 0 when a = 0, b when a = 1.
  mux2 u_and (.a(1'b0), .b(b), .s(a), .y(y_and));

  // a OR b: b when a = 0, 1 when a = 1.
  mux2 u_or (.a(b), .b(1'b1), .s(a), .y(y_or));

  // a XOR b: with b on the select, a when b = 0 and NOT a when b = 1.
  // NOT a is y_not, so XOR costs one more mux.
  mux2 u_xor (.a(a), .b(y_not), .s(b), .y(y_xor));
endmodule
