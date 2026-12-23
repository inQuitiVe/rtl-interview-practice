import { useEffect, useState } from 'react';
import { NavLink, useLocation, useMatch } from 'react-router-dom';
import type { Progress } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { streakText } from '../lib/progress.ts';
import { GraderSelect } from './GraderSelect.tsx';

/** The bar over every page but the session page, whose phase bar replaces it. */
export function TopBar() {
  const { pathname } = useLocation();
  const hidden = useMatch('/session/:id') !== null;
  const [progress, setProgress] = useState<Progress | null>(null);

  // Finishing a session leads to its summary page, so a new route is when the streak can have changed.
  useEffect(() => {
    if (hidden) return;
    api.progress().then(setProgress, () => {});
  }, [pathname, hidden]);

  if (hidden) return null;
  return (
    <header className="topbar">
      <span className="brand">RTL Practice</span>
      <nav>
        <NavLink to="/" end>Floorplan</NavLink>
        <NavLink to="/history">History</NavLink>
        <NavLink to="/notes">Notes</NavLink>
      </nav>
      <div className="topbar-right">
        {progress && <span className={`streak${progress.streakDays === 0 ? ' off' : ''}`}>{streakText(progress)}</span>}
        <GraderSelect />
      </div>
    </header>
  );
}
