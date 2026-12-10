For each of the three snippets below, what hardware does a synthesis tool build, and what, if anything, is wrong with it? In snippet 2, compare the two blocks.

```systemverilog
// Snippet 1
always_comb begin
  if (en) y = d;
end
```

```systemverilog
// Snippet 2: c0, c1 and c2 are unrelated 1-bit signals, and sel is 2 bits wide
always_comb begin
  if      (c0) y = d0;
  else if (c1) y = d1;
  else if (c2) y = d2;
  else         y = d3;
end

always_comb begin
  case (sel)
    2'd0:    z = d0;
    2'd1:    z = d1;
    2'd2:    z = d2;
    default: z = d3;
  endcase
end
```

```systemverilog
// Snippet 3
always_ff @(posedge clk) begin
  b = a;
  c = b;
end
```
