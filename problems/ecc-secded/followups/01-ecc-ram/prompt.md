Now use the code to protect a small memory that also takes byte writes. Build `ecc_ram` with this exact interface:

```systemverilog
module ecc_ram #(
  parameter int DEPTH = 16,
  parameter int AW    = $clog2(DEPTH)
) (
  input  logic          clk,
  input  logic          rst_n,
  input  logic          req_valid,
  output logic          req_ready,
  input  logic          req_write,
  input  logic [AW-1:0] req_addr,
  input  logic [31:0]   req_wdata,
  input  logic [3:0]    req_wstrb,
  output logic          rd_valid,
  output logic [31:0]   rd_data,
  output logic          rd_corrected,
  output logic          rd_uncorrectable,
  output logic          wr_error,
  input  logic          inj_valid,
  input  logic [AW-1:0] inj_addr,
  input  logic [38:0]   inj_mask
);
```

- `rst_n` is an active-low reset, synchronous or asynchronous; it is held low for at least two clock cycles, and `req_valid` and `inj_valid` are 0 while it is low. After reset, `rd_valid = 0`, `wr_error = 0` and no request is in progress.
- **Storage:** `DEPTH` words (`DEPTH` is at least 2), each a 39-bit codeword: 32 data bits protected by a SECDED code as in the main problem (`DATA_W = 32`, `CODE_W = 39`). You submit one file, so if you reuse your `ecc_secded` module, put it in the same file as `ecc_ram`. The storage contents after reset are unknown; the tb reads only words it has written.
- **Requests:** a request is accepted at a rising edge of `clk` where `req_valid = 1` and `req_ready = 1`. The tb keeps `req_valid` at 1 and the other request fields unchanged until the request is accepted; while `req_valid` is 0, the request fields mean nothing. `req_ready` may be 0 while the module is busy, but only in the first three cycles after an accepting edge or after reset is released; at all other times it is 1.
- Requests take effect in the order they are accepted, so a read accepted after a write sees that write. Each request is finished, including any change to the stored word, by the 4th rising edge after the edge that accepted it.
- **Read** (`req_write = 0`; `req_wdata` and `req_wstrb` are ignored): each accepted read gets exactly one response, in the order the reads were accepted. `rd_valid` is 1 for one cycle per response, in one of the four cycles after the accepting edge, with `rd_data` the corrected data and `rd_corrected` and `rd_uncorrectable` as in the decoder of the main problem. `rd_data` can be anything when `rd_uncorrectable = 1`, and all three only matter while `rd_valid = 1`.
- A read that finds one flipped bit may write the corrected codeword back, but does not have to; the tb does not depend on it. A read never changes a word that it finds uncorrectable.
- **Full write** (`req_wstrb = 4'b1111`): the word gets the codeword of `req_wdata`. It needs no read, so a full write over a word with a double error simply replaces it and raises no error.
- **Partial write** (any other non-zero `req_wstrb`): the word must end up holding the codeword of the merged data. Byte k (bits `8k+7` down to `8k`) comes from `req_wdata` if `req_wstrb[k] = 1`, and otherwise from the old word's data after correction. The check bits cover the whole word, so changing one byte means recomputing them from all four bytes (a read-modify-write). If the old word had one flipped bit, the merge uses the corrected data, so the stored word ends up clean.
- **Partial write over an uncorrectable word:** the stored word is left unchanged, so later reads still report it as uncorrectable, and `wr_error` is 1 for exactly one cycle, in one of the four cycles after the accepting edge. Merging into corrupt data and re-encoding it would create a valid-looking codeword with wrong data, which no later read could detect.
- `wr_error` is 0 at all other times. A write never has `req_wstrb = 0`.
- **Fault injection** (for testing only): when `inj_valid = 1` at a rising edge, the stored codeword at `inj_addr` is XORed with `inj_mask`, which has one or two bits set; bit i of the mask flips bit i of your codeword. `inj_addr` and `inj_mask` are ignored while `inj_valid` is 0. The tb injects only into words it has written, and only while the module is idle: `req_valid` is 0 at that edge, and the edge is at least the 5th rising edge after the last accepting edge. It never injects into a word that a read may have written back until that word has been written again.
