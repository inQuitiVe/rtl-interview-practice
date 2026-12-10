With one global order, a slow answer for one ID holds back finished answers for every other ID. Remove that freedom: build `id_reorder_nohol` with this exact interface, the same as before apart from the name:

```systemverilog
module id_reorder_nohol #(
  parameter int SLOTS  = 4,
  parameter int ID_W   = 2,
  parameter int DATA_W = 8,
  parameter int TAG_W  = $clog2(SLOTS)
) (
  input  logic              clk,
  input  logic              rst_n,
  input  logic              req_valid,
  output logic              req_ready,
  input  logic [ID_W-1:0]   req_id,
  output logic              mreq_valid,
  output logic [TAG_W-1:0]  mreq_tag,
  input  logic              mrsp_valid,
  input  logic [TAG_W-1:0]  mrsp_tag,
  input  logic [DATA_W-1:0] mrsp_data,
  output logic              rsp_valid,
  input  logic              rsp_ready,
  output logic [ID_W-1:0]   rsp_id,
  output logic [DATA_W-1:0] rsp_data
);
```

- Every rule of the main problem still holds: slots, `req_ready`, tags, answers from memory, same-ID order, the stable output, and the progress bound.
- A response is deliverable when its memory data has arrived and no older request with the same ID is still undelivered. This is judged right after each rising edge, so an answer that arrives at an edge counts from the cycle after it.
- New rule: if a response is deliverable at the start of two consecutive cycles, `rsp_valid` must be 1 in the second of them. One cycle to react is allowed. A slow answer for one ID must not hold back finished answers for other IDs.
- Which deliverable response goes first is free. A response already on the output still stays there, unchanged, until it is taken, even if another one becomes deliverable.
