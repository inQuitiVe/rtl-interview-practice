import { useEffect, useRef } from 'react';
import type { WhiteboardState } from '../../../shared/types.ts';

export const MAX_ROUNDS = 3;

/** Gate feedback after a graded round: pre-written hints (never AI text), or the missed must points when the board is completed with hints. */
export function HintPanel({ wb, onAppeal, appealing = false, selfGraded = false }: { wb: WhiteboardState; onAppeal: () => void; appealing?: boolean; selfGraded?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  // Submit is pressed at the bottom of the pane; the hints and Appeal are at its top.
  useEffect(() => { root.current?.scrollIntoView({ block: 'nearest' }); }, [wb.round]);
  if (wb.round === 0) return null;
  const revealed = wb.revealedPoints.length > 0;
  return (
    <div className="hints" ref={root}>
      <h3>Round {wb.round} of {MAX_ROUNDS}</h3>
      {revealed ? (
        <>
          <h4>Missing points</h4>
          <ul>
            {wb.revealedPoints.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </>
      ) : wb.visibleHints.length > 0 ? (
        <>
          <p className="muted">{wb.selfChecked ? 'Revise the plan with these questions in mind:' : 'Not yet. Revise the plan with these hints in mind:'}</p>
          <ul>
            {wb.visibleHints.map((h) => (
              <li key={h.pointId}>{h.text}</li>
            ))}
          </ul>
          {/* With the user as the grader there is no verdict to appeal against. */}
          {!wb.selfChecked && !selfGraded && (
            <>
              <p className="muted">If your plan already covers this with an approach the grader missed, you can appeal and move on. Appeals are flagged in the summary.</p>
              <button className="secondary" onClick={onAppeal} disabled={appealing}>Appeal</button>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
