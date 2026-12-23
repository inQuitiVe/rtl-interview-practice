import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { SessionView, SimResult } from '../../../shared/types.ts';
import { mascotLine, type Pose } from '../lib/mascot.ts';
import { useSessionClock } from '../lib/useSessionClock.ts';
import { Mascot } from './Mascot.tsx';

/** The place in the dock for the buttons of the phase on screen; null until the dock is mounted. */
const Slot = createContext<{ element: HTMLElement | null; attach: (el: HTMLElement | null) => void } | null>(null);

export function ActionDockProvider({ children }: { children: ReactNode }) {
  const [element, attach] = useState<HTMLElement | null>(null);
  const slot = useMemo(() => ({ element, attach }), [element]);
  return <Slot.Provider value={slot}>{children}</Slot.Provider>;
}

/** The bar under the panes: the sea lion and what it says, then the buttons of the phase. */
export function ActionDock({ pose, lines }: { pose: Pose; lines: string[] }) {
  const slot = useContext(Slot);
  return (
    <div className="dock" role="group" aria-label="Session actions">
      <Mascot pose={pose} />
      <div className={`say${lines.length === 0 ? ' quiet' : ''}`} role="status">
        {lines.map((l) => <p key={l}>{l}</p>)}
      </div>
      <div className="actions" ref={slot?.attach} />
    </div>
  );
}

/** Puts a phase's buttons into the dock, or leaves them in place on a page without one. */
export function DockActions({ children }: { children: ReactNode }) {
  const slot = useContext(Slot);
  if (!slot) return <div className="actions">{children}</div>;
  return slot.element && createPortal(children, slot.element);
}

/** The dock of a session: it follows the clock, so it can say when the suggested time is over. */
export function SessionDock({ view, waiting, lastSim, returned, between }: { view: SessionView; waiting: boolean; lastSim: SimResult | null; returned: boolean; between: boolean }) {
  const { totalMs } = useSessionClock(view, waiting);
  return <ActionDock {...mascotLine({ view, waiting, lastSim, returned, totalMs, between })} />;
}
