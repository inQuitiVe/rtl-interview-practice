import { useRecord } from '../lib/useRecord.ts';
import { WhiteboardSheet } from './WhiteboardSheet.tsx';

/** The last graded whiteboard round, for reference once the whiteboard phase is over. */
export function WhiteboardReference({ sessionId }: { sessionId: string }) {
  const { record, error } = useRecord(sessionId);
  if (error) return <p className="error">{error}</p>;
  if (!record) return <p>Loading whiteboard…</p>;
  const last = record.whiteboard.at(-1);
  if (!last) return <p className="muted">No whiteboard was submitted.</p>;
  return (
    <>
      <p className="wb-ref-head">
        <span className="muted">Round {last.round}, as submitted</span>
        <a href={`/session/${encodeURIComponent(sessionId)}/whiteboard`} target="_blank" rel="noopener noreferrer">Open in new tab</a>
      </p>
      <WhiteboardSheet sessionId={sessionId} round={last} />
    </>
  );
}
