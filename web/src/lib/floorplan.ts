import { BLOCKS } from '../../../shared/blocks.ts';
import type { BlockId } from '../../../shared/types.ts';

export interface Rect { x: number; y: number; w: number; h: number }
export interface DieLayout {
  /** The size of the drawing (the SVG viewBox): the package around the die included. */
  width: number; height: number;
  /** The die surface, inside the package and its ring of pads. */
  die: Rect;
  /** All six blocks, in BLOCKS order, empty ones included. */
  blocks: { id: BlockId; label: string; rect: Rect }[];
  cells: { problemId: string; block: BlockId; rect: Rect }[];
  /** The corner no block uses, for the chip marking. */
  marking: Rect;
}

const WIDTH = 760;
/** From the edge of the drawing to the die: the package and the pads. */
const RING = 54;
/** Between the edge of the die and the blocks, and between two blocks. */
const GAP = 12;
const CELL = 52;
const CELL_GAP = 10;
/** The sea lion and its START bubble stand on the next-up cell, in the free space above every row of cells. */
const START_H = 30;
const ROW_GAP = START_H + 2;
/** Inside a block: its label on top, then that space, then an edge around the cells. */
export const LABEL_BASELINE = 15;
const LABEL_H = LABEL_BASELINE + 3 + START_H;
const PAD = 12;
const MARKING_H = 96;

/** Under the io block, which spans the top edge: three columns. The marking sits at the foot of the last one. */
const COLUMNS: BlockId[][] = [['clock', 'arb'], ['flow', 'logic'], ['mem']];

/** `n` cells in as few rows as fit `perRow`, the rows as even as they can be, longer ones first. */
function rowsOf(n: number, perRow: number): number[] {
  const rows = Math.ceil(n / perRow);
  return Array.from({ length: rows }, (_, i) => Math.floor(n / rows) + (i < n % rows ? 1 : 0));
}

const perRowIn = (w: number): number => Math.floor((w - 2 * PAD + CELL_GAP) / (CELL + CELL_GAP));
/** An empty block keeps the height of one row, so its label has a block to sit on. */
const heightOf = (n: number, w: number): number => {
  const rows = Math.max(1, rowsOf(n, perRowIn(w)).length);
  return LABEL_H + rows * CELL + (rows - 1) * ROW_GAP + PAD;
};

/** Places every problem on the die: blocks grow with their cells, and the die grows with its blocks. */
export function layoutDie(problems: { id: string; block: BlockId }[]): DieLayout {
  const idsOf = (block: BlockId) => problems.filter((p) => p.block === block).map((p) => p.id);
  const rects = new Map<BlockId, Rect>();
  const left = RING + GAP;
  const inner = WIDTH - 2 * left;

  const io: Rect = { x: left, y: left, w: inner, h: heightOf(idsOf('io').length, inner) };
  rects.set('io', io);

  const top = io.y + io.h + GAP;
  const columnW = (inner - (COLUMNS.length - 1) * GAP) / COLUMNS.length;
  const heights = COLUMNS.map((ids) => ids.map((id) => heightOf(idsOf(id).length, columnW)));
  const total = (hs: number[]) => hs.reduce((sum, h) => sum + h, 0) + (hs.length - 1) * GAP;
  const last = COLUMNS.length - 1;
  const columnsH = Math.max(...heights.map((hs, c) => total(c === last ? [...hs, MARKING_H] : hs)));
  let marking: Rect = { x: 0, y: 0, w: 0, h: 0 };
  COLUMNS.forEach((ids, c) => {
    const x = left + c * (columnW + GAP);
    let y = top;
    ids.forEach((id, i) => {
      // The lowest block of a column reaches down to the bottom edge, but for the column that holds the marking.
      const h = c !== last && i === ids.length - 1 ? top + columnsH - y : heights[c][i];
      rects.set(id, { x, y, w: columnW, h });
      y += h + GAP;
    });
    if (c === last) marking = { x, y, w: columnW, h: top + columnsH - y };
  });

  const cells = BLOCKS.flatMap(({ id: block }) => {
    const r = rects.get(block)!;
    const ids = idsOf(block);
    let next = 0;
    return rowsOf(ids.length, perRowIn(r.w)).flatMap((count, row) => {
      const slot = (r.w - 2 * PAD) / count; // each row spreads over the whole width of its block
      return ids.slice(next, (next += count)).map((problemId, i) => ({
        problemId,
        block,
        rect: { x: r.x + PAD + slot * i + (slot - CELL) / 2, y: r.y + LABEL_H + row * (CELL + ROW_GAP), w: CELL, h: CELL },
      }));
    });
  });

  const dieH = top + columnsH + GAP - RING;
  return {
    width: WIDTH,
    height: dieH + 2 * RING,
    die: { x: RING, y: RING, w: WIDTH - 2 * RING, h: dieH },
    blocks: BLOCKS.map((b) => ({ ...b, rect: rects.get(b.id)! })),
    cells,
    marking,
  };
}

/** What the sea lion and its START bubble take up when this cell is next up, the top of the hop included. */
export const startSpace = (cell: Rect): Rect => ({ x: cell.x - 12, y: cell.y - START_H, w: 88, h: START_H });

/** Where the card of a cell goes over the drawing, in CSS percentages: just under the cell, growing towards the middle. */
export function cardAnchor(problems: { id: string; block: BlockId }[], problemId: string): { left?: string; right?: string; top: string } | null {
  const { width, height, cells } = layoutDie(problems);
  const r = cells.find((c) => c.problemId === problemId)?.rect;
  if (!r) return null;
  const percent = (part: number, whole: number) => `${((part / whole) * 100).toFixed(2)}%`;
  const top = percent(r.y + r.h + 10, height);
  return r.x + r.w / 2 <= width / 2 ? { left: percent(r.x, width), top } : { right: percent(width - r.x - r.w, width), top };
}
