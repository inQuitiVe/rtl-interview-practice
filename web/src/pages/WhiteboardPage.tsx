import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api.ts';
import { WhiteboardSheet } from '../components/WhiteboardSheet.tsx';
import { useRecord } from '../lib/useRecord.ts';

/** The last graded whiteboard round on a page of its own, e.g. for a second screen. It sends no heartbeats. */
export function WhiteboardPage() {
  const { id = '' } = useParams();
  const [title, setTitle] = useState<string | null>(null);
  const { record, error } = useRecord(id);

  useEffect(() => {
    let active = true;
    setTitle(null);
    api.getSession(id).then((v) => active && setTitle(v.problem.meta.title), () => {});
    return () => {
      active = false;
    };
  }, [id]);

  const last = record?.whiteboard.at(-1);
  return (
    <section className="whiteboard-page">
      <h1>{title ? `${title}: whiteboard` : 'Whiteboard'}</h1>
      {error ? (
        <p className="error">{error}</p>
      ) : !record ? (
        <p>Loading…</p>
      ) : last ? (
        <>
          <p className="muted">Round {last.round}, as submitted</p>
          <WhiteboardSheet sessionId={id} round={last} />
        </>
      ) : (
        <p className="muted">No whiteboard was submitted yet.</p>
      )}
    </section>
  );
}
