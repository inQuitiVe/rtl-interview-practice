import type { BlockId } from './types.ts';

/** The blocks of the die, in display order. Every problem sits in exactly one (`block` in its meta.yaml). */
export const BLOCKS: readonly { id: BlockId; label: string }[] = [
  { id: 'io', label: 'I/O & SERIAL' },
  { id: 'clock', label: 'CLOCKING & CDC' },
  { id: 'flow', label: 'FLOW CONTROL' },
  { id: 'arb', label: 'ARBITRATION' },
  { id: 'mem', label: 'MEMORY & CACHE' },
  { id: 'logic', label: 'DATAPATH & FSM' },
];

export const blockLabel = (id: BlockId): string => BLOCKS.find((b) => b.id === id)?.label ?? id;
