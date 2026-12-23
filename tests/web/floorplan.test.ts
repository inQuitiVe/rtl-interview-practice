import type { BlockId } from '../../shared/types.ts';
import { cardAnchor, LABEL_BASELINE, layoutDie, startSpace, type DieLayout, type Rect } from '../../web/src/lib/floorplan.ts';

/** The blocks of the real bank, in the order the server lists its problems. */
const IDS: Record<BlockId, string[]> = {
  io: ['debounce', 'i2s-tx', 'jtag-tap', 'serial-deserializer', 'spi-master'],
  clock: ['async-fifo', 'cdc-handshake', 'clock-divider', 'clock-switch'],
  flow: ['axi-id-reorder', 'axil-regfile', 'credit-flow', 'skid-buffer', 'sync-fifo'],
  arb: ['age-tracker', 'frfcfs-pick', 'rr-arbiter', 'stream-arbiter'],
  mem: ['dram-bank', 'ecc-secded', 'lru-cache', 'refresh-ctrl', 'set-assoc-cache', 'write-buffer'],
  logic: ['complex-mult', 'lfsr', 'mod5-serial', 'mux-logic', 'seq-detector'],
};
const BANK = (Object.entries(IDS) as [BlockId, string[]][])
  .flatMap(([block, ids]) => ids.map((id) => ({ id, block })))
  .sort((a, b) => a.id.localeCompare(b.id));

const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a: Rect, b: Rect) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;

function check(l: DieLayout, n: number) {
  expect(l.cells).toHaveLength(n);
  expect(l.blocks.map((b) => b.id)).toEqual(['io', 'clock', 'flow', 'arb', 'mem', 'logic']);
  expect(inside(l.die, { x: 0, y: 0, w: l.width, h: l.height })).toBe(true);
  for (const b of l.blocks) expect(inside(b.rect, l.die)).toBe(true);
  for (const c of l.cells) {
    expect(inside(c.rect, l.blocks.find((b) => b.id === c.block)!.rect)).toBe(true);
    expect(c.rect.w).toBeGreaterThanOrEqual(44);
    expect(c.rect.h).toBe(c.rect.w);
  }
  l.cells.forEach((a, i) => l.cells.slice(i + 1).forEach((b) => expect(overlap(a.rect, b.rect)).toBe(false)));
  l.blocks.forEach((a, i) => l.blocks.slice(i + 1).forEach((b) => expect(overlap(a.rect, b.rect)).toBe(false)));
  expect(inside(l.marking, l.die)).toBe(true);
  for (const b of l.blocks) expect(overlap(l.marking, b.rect)).toBe(false);
}

it('lays out the real bank', () => {
  expect(BANK).toHaveLength(29);
  const l = layoutDie(BANK);
  check(l, 29);
  expect(l.width).toBe(760);
});

it('lays out an empty block, a crowded block and a new problem', () => {
  check(layoutDie(BANK.filter((p) => p.block !== 'arb')), 25);
  check(layoutDie([...BANK, ...Array.from({ length: 8 }, (_, i) => ({ id: `x${i}`, block: 'clock' as const }))]), 37);
  check(layoutDie([...BANK, ...Array.from({ length: 8 }, (_, i) => ({ id: `m${i}`, block: 'mem' as const }))]), 37);
  check(layoutDie([...BANK, { id: 'new', block: 'io' }]), 30);
  check(layoutDie([...BANK, ...Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, block: 'io' as const }))]), 38);
  check(layoutDie([]), 0);
});

it('the sea lion and its START bubble cover no cell and no block label, whichever cell is next up', () => {
  const crowded = [...BANK, ...Array.from({ length: 8 }, (_, i) => ({ id: `x${i}`, block: 'clock' as const }))];
  for (const bank of [BANK, crowded]) {
    const l = layoutDie(bank);
    for (const next of l.cells) {
      const space = startSpace(next.rect);
      expect(l.cells.filter((c) => overlap(space, c.rect)).map((c) => c.problemId)).toEqual([]);
      const labels = l.blocks.map(({ rect: r }) => ({ x: r.x, y: r.y, w: r.w, h: LABEL_BASELINE + 3 }));
      expect(labels.some((label) => overlap(space, label))).toBe(false);
      expect(inside(space, l.die)).toBe(true);
    }
  }
});

it('the io block touches the top edge of the die', () => {
  const l = layoutDie(BANK);
  expect(l.blocks[0].rect.y - l.die.y).toBeLessThanOrEqual(16);
});

it('keeps the order of the problems within a block', () => {
  const l = layoutDie(BANK);
  const io = l.cells.filter((c) => c.block === 'io');
  expect(io.map((c) => c.problemId)).toEqual(IDS.io);
  expect(io.map((c) => c.rect.x)).toEqual([...io.map((c) => c.rect.x)].sort((a, b) => a - b));
});

it('anchors a card under its cell, on the side with room', () => {
  const l = layoutDie(BANK);
  const rectOf = (id: string) => l.cells.find((c) => c.problemId === id)!.rect;
  const [first, last] = [rectOf('debounce'), rectOf('spi-master')];
  const left = cardAnchor(BANK, 'debounce')!;
  const right = cardAnchor(BANK, 'spi-master')!;
  expect(parseFloat(left.left!)).toBeCloseTo((first.x / l.width) * 100, 1);
  expect(left.right).toBeUndefined();
  expect(parseFloat(right.right!)).toBeCloseTo(((l.width - last.x - last.w) / l.width) * 100, 1);
  expect(right.left).toBeUndefined();
  expect(parseFloat(left.top)).toBeGreaterThan(((first.y + first.h) / l.height) * 100);
  expect(cardAnchor(BANK, 'gone')).toBeNull();
});
