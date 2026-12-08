import type { PhaseKey, SessionView } from '../../../shared/types.ts';
import { formatElapsed } from '../lib/timer.ts';
import { LintWarnings } from './LintWarnings.tsx';

const scoreText = (s?: number) => (s === undefined ? '—' : `${s}/5`);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function SummaryView({ view }: { view: SessionView }) {
  const { state, times, scores, problem } = view;
  const wb = state.whiteboard;
  const flags = [wb.completedWithHints && 'Completed with hints', wb.appealed && 'Appealed', times.overtime && 'Overtime'].filter((f): f is string => !!f);
  const rows: { label: string; phase: PhaseKey; score?: number; detail: string }[] = [
    { label: 'Whiteboard', phase: 'whiteboard', score: scores.whiteboard, detail: plural(wb.round, 'round') },
    { label: 'RTL', phase: 'rtl', score: scores.rtl, detail: plural(state.rtl.attempts, 'testbench run') },
    { label: 'Code review', phase: 'review', score: scores.review, detail: '' },
    ...state.followups.map((f, i) => ({
      label: `Follow-up ${i + 1}`,
      phase: `followup-${i}` as PhaseKey,
      score: scores.followups[i],
      detail: f.type === 'code' ? `code · ${plural(f.attempts, 'testbench run')}` : 'discussion',
    })),
  ];

  return (
    <div className="summary">
      <p className="summary-total">
        Total <strong>{formatElapsed(times.totalActiveMs)}</strong> / {problem.meta.suggestedMinutes} min suggested
      </p>
      {flags.length > 0 && (
        <p className="flags">
          {flags.map((f) => (
            <span key={f} className="badge flag">{f}</span>
          ))}
        </p>
      )}
      <table className="list">
        <thead>
          <tr>
            <th>Phase</th>
            <th>Time</th>
            <th>AI wait</th>
            <th>Score</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const t = times.byPhase[r.phase];
            return (
              <tr key={r.phase}>
                <td>{r.label}</td>
                <td>{t ? formatElapsed(t.activeMs) : '—'}</td>
                <td>{t ? formatElapsed(t.aiWaitMs) : '—'}</td>
                <td>{scoreText(r.score)}</td>
                <td className="muted">{r.detail}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <section>
        <h2>Whiteboard</h2>
        {wb.revealedPoints.length > 0 && (
          <>
            <h3>Points revealed after round 3</h3>
            <ul>
              {wb.revealedPoints.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </>
        )}
        {wb.missingPlus.length > 0 && (
          <p className="muted">Plus points not covered: {wb.missingPlus.join(', ')}</p>
        )}
        <h3>Reviewer observations</h3>
        {wb.observations.filter((o) => o.trim()).length > 0 ? (
          <ul>
            {wb.observations.filter((o) => o.trim()).map((o, i) => (
              <li key={i}>{o}</li>
            ))}
          </ul>
        ) : (
          <p className="muted">None.</p>
        )}
      </section>

      <section>
        <h2>RTL</h2>
        <LintWarnings warnings={state.rtl.lintWarnings} />
      </section>

      <section>
        <h2>Code review</h2>
        {state.review ? (
          <>
            <p>Score {state.review.score}/5</p>
            <p className="prose">{state.review.comments}</p>
          </>
        ) : (
          <p className="muted">Not reviewed.</p>
        )}
      </section>

      {state.followups.map((f, i) => (
        <section key={i}>
          <h2>
            Follow-up {i + 1} ({f.type})
          </h2>
          {f.type === 'code' ? (
            <>
              <p>{f.passed ? `Passed after ${plural(f.attempts, 'testbench run')}.` : `Not passed (${plural(f.attempts, 'testbench run')}).`}</p>
              {f.notes?.trim() && (
                <>
                  <h3>Design notes</h3>
                  <p className="prose">{f.notes}</p>
                </>
              )}
            </>
          ) : (
            <>
              <p>{f.score !== undefined ? `Score ${f.score}/5` : 'Not answered.'}</p>
              {f.feedback && <p className="prose">{f.feedback}</p>}
              {f.referencePoints && f.referencePoints.length > 0 && (
                <>
                  <h3>Reference points</h3>
                  <ul>
                    {f.referencePoints.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </section>
      ))}
    </div>
  );
}
