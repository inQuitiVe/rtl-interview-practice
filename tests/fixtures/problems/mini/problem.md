# Mini counter

Design `dummy`: after `start` is pulsed, assert `done` exactly 3 cycles later with `count == 3`.

```systemverilog
module dummy(input logic clk, rst_n, start, output logic done, output logic [3:0] count);
```
