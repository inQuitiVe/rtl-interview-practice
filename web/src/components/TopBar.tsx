import { useEffect, useState } from 'react';
import { NavLink, useLocation, useMatch } from 'react-router-dom';
import type { Progress } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { PROGRESS_CHANGED, streakText } from '../lib/progress.ts';
import { GraderSelect } from './GraderSelect.tsx';

/** The bar over every page but the session page, whose phase bar replaces it. */
export function TopBar() {
  const { pathname } = useLocation();
  const hidden = useMatch('/session/:id') !== null;
  const [progress, setProgress] = useState<Progress | null>(null);

  // Finishing a session leads to its summary page, so a new route is when the streak can have changed; deleting records says so itself.
  useEffect(() => {
    if (hidden) return;
    const load = () => void api.progress().then(setProgress, () => {});
    load();
    window.addEventListener(PROGRESS_CHANGED, load);
    return () => window.removeEventListener(PROGRESS_CHANGED, load);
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
