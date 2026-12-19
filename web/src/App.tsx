import { NavLink, Route, Routes } from 'react-router-dom';
import { GraderSelect } from './components/GraderSelect.tsx';
import { HistoryPage } from './pages/HistoryPage.tsx';
import { NotePage } from './pages/NotePage.tsx';
import { NotesListPage } from './pages/NotesListPage.tsx';
import { ProblemListPage } from './pages/ProblemListPage.tsx';
import { SessionPage } from './pages/SessionPage.tsx';
import { SummaryPage } from './pages/SummaryPage.tsx';
import { WhiteboardPage } from './pages/WhiteboardPage.tsx';

export function App() {
  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">RTL Practice</span>
        <nav>
          <NavLink to="/" end>Problems</NavLink>
          <NavLink to="/history">History</NavLink>
          <NavLink to="/notes">Notes</NavLink>
        </nav>
        <GraderSelect />
      </header>
      <main>
        <Routes>
          <Route path="/" element={<ProblemListPage />} />
          <Route path="/session/:id" element={<SessionPage />} />
          <Route path="/session/:id/summary" element={<SummaryPage />} />
          <Route path="/session/:id/whiteboard" element={<WhiteboardPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/notes" element={<NotesListPage />} />
          <Route path="/notes/:slug" element={<NotePage />} />
          <Route path="*" element={<p>Page not found.</p>} />
        </Routes>
      </main>
    </div>
  );
}
