import { useMemo, type KeyboardEvent } from 'react';
import type { ProblemSummary } from '../../../shared/types.ts';
import { LABEL_BASELINE, layoutDie, startSpace, type DieLayout, type Rect } from '../lib/floorplan.ts';
import { chipMarking, standingLabel } from '../lib/standing.ts';
import { SeaLion } from './SeaLion.tsx';

interface Props {
  problems: ProblemSummary[]; nextUpId?: string; selectedId: string | null; dimmed: ReadonlySet<string>;
  onSelect: (problemId: string) => void;
}

const PACKAGE_INSET = 14;
const PAD = { long: 22, short: 20, inset: 22, pitch: 38 };

/** Props that make an SVG group act as a button. */
const pressable = (onPress: () => void) => ({
  role: 'button',
  tabIndex: 0,
  onClick: onPress,
  onKeyDown: (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); // Space would scroll the page
    onPress();
  },
});

/** The bond pads: as many as fit along each side of the die, centred. */
function pads({ width, height, die }: DieLayout): Rect[] {
  const along = (from: number, length: number) => {
    const n = Math.floor(length / PAD.pitch);
    const first = from + (length - (n - 1) * PAD.pitch - PAD.short) / 2;
    return Array.from({ length: n }, (_, i) => first + i * PAD.pitch);
  };
  return [
    ...along(die.x, die.w).flatMap((x) => [PAD.inset, height - PAD.inset - PAD.long].map((y) => ({ x, y, w: PAD.short, h: PAD.long }))),
    ...along(die.y, die.h).flatMap((y) => [PAD.inset, width - PAD.inset - PAD.long].map((x) => ({ x, y, w: PAD.long, h: PAD.short }))),
  ];
}

/** Three short wires wherever two blocks face each other across a gap, and from the pads to the io block. */
function nets({ blocks, die }: DieLayout): string {
  const paths: string[] = [];
  const spread = (from: number, to: number) => [0.3, 0.4, 0.5].map((f) => from + (to - from) * f);
  const io = blocks[0].rect;
  for (const f of [0.1, 0.3, 0.5, 0.7, 0.9]) paths.push(`M${io.x + io.w * f} ${die.y}V${io.y}`);
  for (const { rect: a } of blocks) {
    for (const { rect: b } of blocks) {
      const gapX = b.x - (a.x + a.w);
      const gapY = b.y - (a.y + a.h);
      const [y0, y1] = [Math.max(a.y, b.y), Math.min(a.y + a.h, b.y + b.h)];
      const [x0, x1] = [Math.max(a.x, b.x), Math.min(a.x + a.w, b.x + b.w)];
      if (gapX > 0 && gapX <= 16 && y1 - y0 > 30) spread(y0, y1).forEach((y) => paths.push(`M${a.x + a.w} ${y}H${b.x}`));
      if (gapY > 0 && gapY <= 16 && x1 - x0 > 30) spread(x0, x1).forEach((x) => paths.push(`M${x} ${a.y + a.h}V${b.y}`));
    }
  }
  return paths.join('');
}

function Cell({ problem: p, rect: r, selected, dim, onSelect }: { problem: ProblemSummary; rect: Rect; selected: boolean; dim: boolean; onSelect: (id: string) => void }) {
  const { id, title, difficulty, mark } = p.meta;
  const resume = p.resumeSessionId !== undefined;
  const name = `${title}, ${difficulty}, ${standingLabel(p.standing)}${resume ? ', resume' : ''}`;
  const classes = ['cell', p.standing, selected && 'selected', dim && 'dim', resume && 'resume'].filter(Boolean).join(' ');
  const cx = r.x + r.w / 2;
  const corner = { x: r.x + r.w - 15, y: r.y + 5 };
  return (
    <g className={classes} {...pressable(() => onSelect(id))} aria-pressed={selected} aria-label={name}>
      <title>{name}</title>
      {p.standing === 'hot' && <rect className="pulse" x={r.x} y={r.y} width={r.w} height={r.h} rx="10" />}
      <rect className="cell-body" x={r.x} y={r.y} width={r.w} height={r.h} rx="10" />
      <text className={`cell-mark${mark.length > 5 ? ' long' : ''}`} x={cx} y={r.y + r.h / 2 + 5}>{mark}</text>
      <circle className={`cell-dot ${difficulty}`} cx={cx} cy={r.y + r.h - 9} r="2.8" />
      {p.standing === 'gold' && (
        <path className="cell-star" transform={`translate(${corner.x} ${corner.y})`} d="M5 0l1.5 3.3 3.5.4-2.6 2.4.7 3.5L5 7.9 1.9 9.6l.7-3.5L0 3.7l3.5-.4z" />
      )}
      {p.standing === 'placed' && <path className="cell-check" d={`M${corner.x} ${corner.y + 5}l3 3 5-6`} />}
      {resume && <path className="cell-resume" d={`M${r.x + 6} ${r.y + 5}v8l7-4z`} />}
    </g>
  );
}

/** The problem bank drawn as a chip: one block per topic, one cell per problem. */
export function FloorplanDie({ problems, nextUpId, selectedId, dimmed, onSelect }: Props) {
  const layout = useMemo(() => layoutDie(problems.map((p) => ({ id: p.meta.id, block: p.meta.block }))), [problems]);
  const { width, height, die, marking } = layout;
  const byId = new Map(problems.map((p) => [p.meta.id, p]));
  const nextUp = nextUpId === undefined ? undefined : byId.get(nextUpId);
  const nextUpCell = layout.cells.find((c) => c.problemId === nextUpId);
  const start = nextUpCell && startSpace(nextUpCell.rect);
  const [line1, line2, line3] = chipMarking(problems);
  const rows = Array.from({ length: Math.floor((die.h - 8) / 14) }, (_, i) => die.y + 12 + i * 14);

  return (
    <svg className="floorplan" viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Floorplan of the problem bank">
      <g aria-hidden="true">
        <rect className="package" x={PACKAGE_INSET} y={PACKAGE_INSET} width={width - 2 * PACKAGE_INSET} height={height - 2 * PACKAGE_INSET} rx="14" />
        {pads(layout).map((p) => <rect key={`${p.x},${p.y}`} className="pad" x={p.x} y={p.y} width={p.w} height={p.h} rx="3" />)}
        <rect className="die" x={die.x} y={die.y} width={die.w} height={die.h} rx="6" />
        {rows.map((y) => <line key={y} className="cell-row" x1={die.x + 5} x2={die.x + die.w - 5} y1={y} y2={y} />)}
        <path className="net" d={nets(layout)} />
      </g>
      {layout.blocks.map(({ id, label, rect: r }) => (
        <g key={id}>
          <rect className="block" x={r.x} y={r.y} width={r.w} height={r.h} rx="10" />
          <text className="block-label" x={r.x + 12} y={r.y + LABEL_BASELINE}>{label}</text>
        </g>
      ))}
      <g className="marking">
        <text className="marking-name" x={marking.x + 6} y={marking.y + 34}>{line1}</text>
        <text x={marking.x + 6} y={marking.y + 54}>{line2}</text>
        <text x={marking.x + 6} y={marking.y + 71}>{line3}</text>
      </g>
      {layout.cells.map(({ problemId, rect }) => (
        <Cell key={problemId} problem={byId.get(problemId)!} rect={rect} selected={selectedId === problemId} dim={dimmed.has(problemId)} onSelect={onSelect} />
      ))}
      {nextUp && start && (
        <g className="start-bubble" {...pressable(() => onSelect(nextUp.meta.id))} aria-label={`START: ${nextUp.meta.title}`}>
          <svg x={start.x} y={start.y} width="30" height="30" viewBox="0 0 64 64" aria-hidden="true"><SeaLion /></svg>
          <g className="hop">
            <path d={`M${start.x + 38} ${start.y + 5}h42a6 6 0 0 1 6 6v6a6 6 0 0 1 -6 6h-30l-5 5l-3 -5h-4a6 6 0 0 1 -6 -6v-6a6 6 0 0 1 6 -6z`} />
            <text x={start.x + 59.5} y={start.y + 18}>START</text>
          </g>
        </g>
      )}
    </svg>
  );
}
