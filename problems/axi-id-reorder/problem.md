# ID Ordering Buffer

Masters send read requests, each with an ID, as in AXI. This problem's ordering rule is: responses with the same ID return to the master in the order the requests were made, and responses with different IDs may return in any order. The memory behind this module answers in any order, for example because a DRAM scheduler serves row hits first. Design the module that sits between them: it tags each request on its way to memory and returns the answers upstream in an order the rule allows. Build it with this exact interface:

```systemverilog
module id_reorder #(
  parameter int SLOTS  = 4,
  parameter int ID_W   = 2,
  parameter int DATA_W = 8,
  parameter int TAG_W  = $clog2(SLOTS)
) (
  input  logic              clk,
  input  logic              rst_n,
  // read requests from upstream
  input  logic              req_valid,
  output logic              req_ready,
  input  logic [ID_W-1:0]   req_id,
  // tagged request to memory
  output logic              mreq_valid,
  output logic [TAG_W-1:0]  mreq_tag,
  // responses from memory, in any order
  input  logic              mrsp_valid,
  input  logic [TAG_W-1:0]  mrsp_tag,
  input  logic [DATA_W-1:0] mrsp_data,
  // responses to upstream
  output logic              rsp_valid,
  input  logic              rsp_ready,
  output logic [ID_W-1:0]   rsp_id,
  output logic [DATA_W-1:0] rsp_data
);
```

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. After reset all slots are free and `rsp_valid = 0`.
- `SLOTS` is at least 2 and not necessarily a power of two. `TAG_W` is `$clog2(SLOTS)`. `ID_W` and `DATA_W` are at least 1. Addresses travel beside the requests and are left out of this problem.
- **Slots:** the module has `SLOTS` slots. A slot is in use from the rising edge at which its request is accepted until the rising edge at which its response is delivered upstream, and it is free from then on.
- **Requests:** a request is accepted at a rising edge where `req_valid = 1` and `req_ready = 1`. `req_ready` is 1 exactly when at least one slot is free. It depends only on the module's state, not on any input in the same cycle, so upstream may compute `req_valid` from `req_ready` without forming a combinational loop.
- **To memory:** in the same cycle, `mreq_valid = req_valid && req_ready`, and `mreq_tag` is the slot given to that request, which may be any free slot. The request goes to memory at that edge. Memory answers out of order, so the tag is how each answer finds its request. While `mreq_valid = 0`, `mreq_tag` may hold any value.
- **From memory:** memory answers every request exactly once, at a rising edge later than the one that accepted it, in any order. An answer is `mrsp_valid = 1` with the request's tag on `mrsp_tag` and its data on `mrsp_data`; at most one answer arrives per edge, and while `mrsp_valid = 0` the other two mean nothing. There is no ready signal on this side, so the module must take every answer. The slot reserved when the request was accepted guarantees room for its answer, and that is what keeps the system free of deadlock.
- **Upstream:** a response is delivered at a rising edge where `rsp_valid = 1` and `rsp_ready = 1`. Each request gets exactly one response, with its own ID on `rsp_id` and its memory data on `rsp_data`. While `rsp_valid = 0`, `rsp_id` and `rsp_data` may hold any value.
- **Order:** responses with the same ID are delivered in the order their requests were accepted. The master tells responses apart only by their ID, so within one ID it relies on the order. Responses with different IDs may be delivered in any order. Delivering all responses in plain request order, ignoring IDs, is allowed in this problem.
- **Stable output:** once `rsp_valid` is 1, it stays 1, and `rsp_id` and `rsp_data` stay unchanged, until that response is delivered. The receiver may take the response in any later cycle and must see the same thing. `rsp_valid`, `rsp_id` and `rsp_data` do not depend on `rsp_ready` in the same cycle. The receiver may compute `rsp_ready` from `rsp_valid`, so a path back would form a combinational loop.
- **Progress:** if, from some cycle on, no request is accepted and `rsp_ready` stays 1, every outstanding response is delivered within `4 * SLOTS + 10` cycles after that cycle or after memory's last answer, whichever is later. The master is waiting for every answer, so none may be held back forever.
