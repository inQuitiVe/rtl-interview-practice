import type { WhiteboardRoundRecord } from '../../../shared/types.ts';
import { api } from '../api.ts';

/** One submitted whiteboard round, read-only: the diagram, the ports and the tradeoffs. */
export function WhiteboardSheet({ sessionId, round }: { sessionId: string; round: WhiteboardRoundRecord }) {
  return (
    <div className="wb-sheet">
      {round.image ? (
        <img src={api.fileUrl(sessionId, round.image)} alt={`Whiteboard, round ${round.round}`} />
      ) : (
        <p className="muted">No image saved.</p>
      )}
      <h4>Ports</h4>
      {round.ports.trim() ? <pre>{round.ports}</pre> : <p className="muted">None.</p>}
      <h4>Tradeoffs</h4>
      {round.tradeoffs.trim() ? <p className="prose">{round.tradeoffs}</p> : <p className="muted">None.</p>}
    </div>
  );
}
