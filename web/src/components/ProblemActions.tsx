import type { ProblemSummary } from '../../../shared/types.ts';

interface Props { problem: ProblemSummary; starting: string | null; onStart: (problemId: string) => void; onResume: (sessionId: string) => void }

/** The only buttons that open a session: Start, Again, or Resume with Start over beside it. */
export function ProblemActions({ problem, starting, onStart, onResume }: Props) {
  const { id } = problem.meta;
  const { resumeSessionId } = problem;
  const busy = starting !== null;
  const start = (label: string, className?: string) => (
    <button type="button" className={className} disabled={busy} onClick={() => onStart(id)}>
      {starting === id ? 'Starting…' : label}
    </button>
  );
  return (
    <span className="problem-actions">
      {resumeSessionId ? (
        <>
          <button type="button" disabled={busy} onClick={() => onResume(resumeSessionId)}>Resume</button>
          {start('Start over', 'secondary')}
        </>
      ) : (
        start(problem.finishedSessions === 0 ? 'Start' : 'Again', problem.finishedSessions === 0 ? undefined : 'secondary')
      )}
    </span>
  );
}
