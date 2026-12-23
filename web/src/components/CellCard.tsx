import { useEffect, useRef } from 'react';
import { blockLabel } from '../../../shared/blocks.ts';
import type { ProblemSummary } from '../../../shared/types.ts';
import { relativeDay } from '../lib/relativeDay.ts';
import { standingLabel } from '../lib/standing.ts';
import { formatElapsed } from '../lib/timer.ts';
import { Companies } from './Companies.tsx';
import { ProblemActions } from './ProblemActions.tsx';
import { StandingMark } from './StandingMark.tsx';

interface Props {
  problem: ProblemSummary; now: number; starting: string | null;
  onStart: (problemId: string) => void; onResume: (sessionId: string) => void; onClose: () => void;
}

/** What a selected cell stands for, and the button that opens a session of it. */
export function CellCard({ problem: p, now, starting, onStart, onResume, onClose }: Props) {
  const { title, block, difficulty, suggestedMinutes, companies } = p.meta;
  const root = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  // Take the focus while open, and hand it back to the cell or row that opened the card.
  useEffect(() => {
    const card = root.current!;
    const opener = document.activeElement;
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: 'nearest' }); // a table row can open it from far below the die
    return () => {
      const lost = document.activeElement === null || document.activeElement === document.body || card.contains(document.activeElement);
      if (lost && (opener instanceof HTMLElement || opener instanceof SVGElement)) opener.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close.current();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, []);

  return (
    <div className="cell-card card" role="dialog" aria-label={title} tabIndex={-1} ref={root}>
      <button type="button" className="cell-card-close" aria-label="Close" onClick={onClose}>✕</button>
      <span className="label">{blockLabel(block)}</span>
      <h3>{title}</h3>
      <p className="cell-card-meta">
        <span className={`diff ${difficulty}`}>{difficulty}</span>
        <span className="num">{suggestedMinutes} min</span>
      </p>
      <dl>
        <div><dt>Standing</dt><dd><StandingMark standing={p.standing} /> {standingLabel(p.standing)}</dd></div>
        <div><dt>Best</dt><dd className="num">{p.bestTotalMs === undefined ? '—' : formatElapsed(p.bestTotalMs)}</dd></div>
        <div><dt>Last practiced</dt><dd>{p.lastPracticedAt ? relativeDay(p.lastPracticedAt, now) : 'never'}</dd></div>
        {companies.length > 0 && <div><dt>Asked at</dt><dd><Companies companies={companies} /></dd></div>}
      </dl>
      <ProblemActions problem={p} starting={starting} onStart={onStart} onResume={onResume} />
    </div>
  );
}
