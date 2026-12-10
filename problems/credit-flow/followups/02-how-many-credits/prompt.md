Put the two ends together, all on one clock:

- `credit_tx` is the sender from the main problem. It does not use a credit in the cycle it arrives: `in_ready` is 1 only when its count, as updated at the last rising edge, is at least 1. Its `out_valid` and `out_data` come straight from flip-flops.
- On the way out, `out_valid` and `out_data` pass through three pipeline registers before they reach `credit_rx`'s `in_valid` and `in_data`.
- `credit_rx` is the receiver from the previous follow-up: a word that arrives at a rising edge is on its output from the next cycle, and `credit_out` is 1 in the cycle right after the rising edge where the word leaves. Downstream of it, `out_ready` is always 1.
- On the way back, `credit_out` passes through two pipeline registers before it reaches `credit_tx`'s `credit_in`.
- Upstream of `credit_tx`, `in_valid` is always 1.

What is the smallest `CREDITS` for which a word goes through every cycle? What throughput do you get with fewer credits, for example with `CREDITS = 6`?
