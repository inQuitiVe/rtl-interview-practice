# Logic Gates from a 2:1 Mux

You are given this 2:1 multiplexer. Its output `y` is `a` when `s = 0` and `b` when `s = 1`:

```systemverilog
module mux2 (
  input  logic a,
  input  logic b,
  input  logic s,
  output logic y
);
  assign y = s ? b : a;
endmodule
```

Using only `mux2`, build the logic gates NOT, AND, OR and XOR, with this exact interface:

```systemverilog
module mux_gates (
  input  logic a,
  input  logic b,
  output logic y_not,  // NOT a
  output logic y_and,  // a AND b
  output logic y_or,   // a OR b
  output logic y_xor   // a XOR b
);
```

## Behavior

- `mux_gates` is purely combinational: there is no clock and no reset. `y_not` is NOT `a`, `y_and` is `a` AND `b`, `y_or` is `a` OR `b`, and `y_xor` is `a` XOR `b`, for all four combinations of `a` and `b`. Each output depends only on the current `a` and `b`.
- `mux2` is the only logic you may use. `mux_gates` contains only instances of `mux2`, wires between them, and the constants `1'b0` and `1'b1`: no operators, no `assign` with logic, no `always` block and no other modules. Writing `a & b` would let the synthesis tool choose the gates, and the point is to derive each gate from the behavior of the mux.
- Include `mux2` in your file unchanged, next to `mux_gates`. You submit one file, and the testbench does not define `mux2`, so it is compiled from your file.
- Use as few `mux2` instances as you can for each output. Every extra mux costs area, and every mux that a signal passes through in series adds delay.
- The testbench checks the four truth tables. The code review checks the structure: only `mux2` instances and constants, `mux2` unchanged, and the number of instances.
