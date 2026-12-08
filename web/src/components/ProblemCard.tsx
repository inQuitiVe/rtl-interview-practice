import { Fragment } from 'react';
import type { ProblemSummary } from '../../../shared/types.ts';
import { relativeDay } from '../lib/relativeDay.ts';
import { formatElapsed } from '../lib/timer.ts';

export function ProblemCard({ problem: p, now, onStart, starting }: { problem: ProblemSummary; now: number; onStart: (id: string) => void; starting: string | null }) {
  const { id, title, difficulty, tags, companies } = p.meta;
  const attempts = p.attempts === 0 ? 'not tried yet' : p.attempts === 1 ? '1 attempt' : `${p.attempts} attempts`;
  const stats = [
    p.bestTotalMs !== undefined ? `Best ${formatElapsed(p.bestTotalMs)}` : null,
    p.lastPracticedAt ? relativeDay(p.lastPracticedAt, now) : null,
  ].filter((s): s is string => s !== null);
  return (
    <article className="problem-card" aria-label={title}>
      <div className="card-top">
        <span className={`badge ${difficulty}`}>{difficulty.charAt(0).toUpperCase() + difficulty.slice(1)}</span>
        <span className="card-attempts">{attempts}</span>
      </div>
      <h3>{title}</h3>
      <div className="card-tags">
        {tags.map((t) => (
          <span key={t} className="tag">{t}</span>
        ))}
      </div>
      {companies.length > 0 && (
        <p className="card-companies">
          {companies.map((c, i) => (
            <Fragment key={c.name}>
              {i > 0 && ', '}
              <span title={c.note ? `${c.source} — ${c.note}` : c.source}>{c.name}</span>
            </Fragment>
          ))}
        </p>
      )}
      <div className="card-foot">
        <span className="card-stats">{stats.length > 0 ? stats.join(' · ') : '—'}</span>
        <button onClick={() => onStart(id)} disabled={starting !== null}>
          {starting === id ? 'Starting…' : 'Start'}
        </button>
      </div>
    </article>
  );
}
