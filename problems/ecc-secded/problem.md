# SECDED ECC Encoder and Decoder

A memory controller stores each data word together with a few check bits, so that it can find and fix bit errors when the word is read back. Build a combinational encoder and decoder for a SECDED code (single-error correcting, double-error detecting), with this exact interface:

```systemverilog
module ecc_secded #(
  parameter int DATA_W = 32,
  parameter int CODE_W = 39
) (
  input  logic [DATA_W-1:0] enc_data,
  output logic [CODE_W-1:0] enc_code,
  input  logic [CODE_W-1:0] dec_code,
  output logic [DATA_W-1:0] dec_data,
  output logic              dec_corrected,
  output logic              dec_uncorrectable
);
```

## Behavior

- Stored bits can flip, for example after a particle strike or in a weak, leaky cell. Single-bit flips are by far the most common memory error, so the controller fixes them on the fly as words are read.
- The module is purely combinational: there is no clock and no reset. The encoder and the decoder are independent paths: `enc_code` depends only on `enc_data`, and `dec_data`, `dec_corrected` and `dec_uncorrectable` depend only on `dec_code`.
- `CODE_W = DATA_W + r + 1`, where `r` is the smallest integer with `2^r >= DATA_W + r + 1`. The design only needs to work when `CODE_W` follows this rule. It is tested with four `DATA_W`/`CODE_W` pairs: 8/13, 16/22, 32/39 and 64/72.
- `enc_code` is the codeword for `enc_data`. You choose the bit layout freely: where the data bits and the check bits sit, and which SECDED code you use (for example extended Hamming or Hsiao). The layout is free because only this module's own decoder ever reads these codewords.
- `dec_code` is a codeword that this module's encoder produced, with at most two bits flipped, in any positions, check bits included.
  - No bit flipped: `dec_data` is the original data, `dec_corrected = 0` and `dec_uncorrectable = 0`.
  - One bit flipped, anywhere: `dec_data` is the original data, `dec_corrected = 1` and `dec_uncorrectable = 0`.
  - Two bits flipped: `dec_uncorrectable = 1` and `dec_corrected = 0`; `dec_data` can be anything. A decoder that can only correct single flips would mistake two flips for one flip somewhere else and "correct" a third, wrong bit. Corrupt data that is reported can be handled (retried, or the system stopped safely); corrupt data that is silently used cannot.
  - Three or more bits flipped: not tested; any output is acceptable.
