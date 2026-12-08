# LRU Cache

Build a small fully associative key-value cache with least-recently-used replacement. Design it with this exact interface:

```systemverilog
module lru_cache #(
  parameter int WAYS  = 4,
  parameter int KEY_W = 8,
  parameter int VAL_W = 8
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             req_valid,
  input  logic             req_write,
  input  logic [KEY_W-1:0] req_key,
  input  logic [VAL_W-1:0] req_wdata,
  output logic             resp_valid,
  output logic             resp_hit,
  output logic [VAL_W-1:0] resp_rdata
);
```

## Behavior

- The cache holds up to `WAYS` entries, each a (key, value) pair with a unique key. `WAYS` is at least 2 and need not be a power of two.
- A request is taken on every rising edge where `req_valid = 1`. Requests may come back to back, and each one sees the effects of all earlier requests.
- **Read** (`req_write = 0`): on a hit, respond with the entry's value; the entry becomes the most recently used. On a miss, nothing changes.
- **Write** (`req_write = 1`): if the key is present, overwrite its value. Otherwise, store the new entry in an empty slot if there is one, or else replace the **least recently used** entry. Either way, the written entry becomes the most recently used.
- **Response:** in the cycle right after the edge that took a request, `resp_valid = 1` and `resp_hit` says whether the key was present before the request. For a read hit, `resp_rdata` is the value. `resp_rdata` is not checked for misses or writes. In every other cycle `resp_valid = 0`.
- `rst_n` is an active-low asynchronous reset that empties the cache and clears `resp_valid`.
