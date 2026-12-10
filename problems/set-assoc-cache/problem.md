# Set-Associative Write-Back Cache

Build a small cache that sits between a core and a memory. It keeps copies of recently used words so that most core requests finish without going to memory. It is set associative, replaces the least recently used line of a set, and writes modified data back to memory only when it is evicted. Design it with this exact interface:

```systemverilog
module sa_cache #(
  parameter int ADDR_W = 8,
  parameter int DATA_W = 8,
  parameter int SETS   = 4,
  parameter int WAYS   = 2
) (
  input  logic              clk,
  input  logic              rst_n,
  // core side
  input  logic              req_valid,
  output logic              req_ready,
  input  logic              req_write,
  input  logic [ADDR_W-1:0] req_addr,
  input  logic [DATA_W-1:0] req_wdata,
  output logic              resp_valid,
  output logic [DATA_W-1:0] resp_rdata,
  // memory side
  output logic              mem_req_valid,
  input  logic              mem_req_ready,
  output logic              mem_req_write,
  output logic [ADDR_W-1:0] mem_req_addr,
  output logic [DATA_W-1:0] mem_req_wdata,
  input  logic              mem_resp_valid,
  input  logic [DATA_W-1:0] mem_resp_rdata
);
```

## Behavior

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles. After reset every line of the cache is invalid. Reset does not change the memory, so data that was only in the cache is lost.
- **Size:** each address holds one `DATA_W`-bit word, and a cache line holds one word. `SETS` and `WAYS` are powers of two, at least 2. The design must work for any such values, not only the defaults. It is tested with `SETS = 4, WAYS = 2` and with `SETS = 2, WAYS = 4`, both with `ADDR_W = 8` and `DATA_W = 8`.
- **Index and tag:** the low `log2(SETS)` bits of an address are its index, which selects one of the sets. The remaining upper bits are its tag, which is stored with the line. The line for an address can be in any of the `WAYS` ways of the set its index selects, and nowhere else. This keeps a lookup small: only the `WAYS` lines of one set can hold the address, not every line in the cache.
- **Hit:** a request hits when its set holds a valid line with the request's tag. A read hit responds with the line's data. A write hit replaces the line's data and marks the line dirty. A hit makes no memory request.
- **Replacement:** on a miss, the new line goes into an invalid way of the set if there is one, and nothing is evicted. Otherwise the least recently used line of the set is evicted. Recency is exact and kept per set: every read hit, every write hit and every newly installed line makes that line the most recently used of its set. A recently used line is the one most likely to be used again, so the line that has gone unused longest is the best one to give up.
- **Write-back:** an evicted dirty line is written to memory at its own address, rebuilt from its stored tag and the set's index. An evicted clean line is dropped with no memory request. Memory is then updated only when a modified line leaves the cache, which saves memory bandwidth when a line is written many times.
- **Read miss:** write the victim back if it is dirty, read the word from memory, install it as a clean line, and respond with it.
- **Write miss:** write the victim back if it is dirty, then install the written word as a dirty line. No memory read is made: a line is one word, so the write supplies the whole line.
- **Core requests:** the cache serves one request at a time. A request is presented with `req_valid = 1` and is accepted at a rising edge where `req_valid = 1` and `req_ready = 1`. `req_write`, `req_addr` and `req_wdata` stay stable from the cycle `req_valid` goes to 1 until the request is accepted; after that they can be anything. `req_wdata` is ignored for reads. A request is outstanding from the cycle it is first presented through the cycle of its response, and the next request is presented only after that.
- **Response:** every request, read or write, gets one response: `resp_valid = 1` for exactly one cycle. For a read, `resp_rdata` is the data in that cycle; for a write it can be anything. In every other cycle `resp_valid = 0`. The response comes at least one cycle after the request is accepted. It also comes no earlier than the cycle in which the request's last memory request is accepted and, for a read miss, no earlier than the cycle in which the read data arrives. Then all of a request's memory traffic is over before the next request starts, so a later read can never reach memory ahead of an earlier write-back to the same address.
- **Time limit:** counting from the cycle a request is first presented through its response cycle, at most 8 cycles may pass in which the cache is not waiting for memory. The cache is waiting for memory in a cycle where `mem_req_valid = 1` and `mem_req_ready = 0`, and in the cycles after a memory read is accepted and before the cycle in which its data arrives. The core waits for every response, so each cycle the cache adds on top of the memory's time delays the core.
- **Memory requests:** the cache makes a memory request with `mem_req_valid = 1`, `mem_req_write` (1 for a write, 0 for a read), `mem_req_addr` and, for a write, `mem_req_wdata`. The request is accepted at a rising edge where `mem_req_valid = 1` and `mem_req_ready = 1`. Once `mem_req_valid` is 1, it stays 1, and `mem_req_write`, `mem_req_addr` and (for a write) `mem_req_wdata` keep their values until the request is accepted. The memory may take a waiting request at any edge where it is ready, so a request that changes or is withdrawn while it waits can be lost, or reach memory in a form the cache did not intend.
- **Memory answers:** a memory write is done when it is accepted and gets no answer. A memory read gets its data in exactly one cycle with `mem_resp_valid = 1`, at least one cycle after the read is accepted; `mem_resp_rdata` is the word in that cycle. The cache keeps at most one memory read outstanding (accepted, data not yet arrived) at a time. The memory's contents start out arbitrary, and the number of cycles it takes to accept a request or to return data varies.
- **Memory traffic:** each core request causes exactly the memory requests described above and no others: none for a hit, one write for a dirty victim, and one read for a read miss. When a read miss needs both, the write-back and the read may be sent in either order. No memory request is made while no core request is outstanding.
