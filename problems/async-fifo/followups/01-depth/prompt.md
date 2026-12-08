Your FIFO sits between a writer and a reader. The writer sends bursts of 64 words, one word per `wclk` cycle at 200 MHz, and between bursts it is idle long enough for the FIFO to drain. The reader takes one word per `rclk` cycle at 100 MHz whenever data is there.

How deep must the FIFO be so that no word is lost, and what else changes the number?
