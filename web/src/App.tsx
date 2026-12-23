import { Route, Routes } from 'react-router-dom';
import { TopBar } from './components/TopBar.tsx';
import { HistoryPage } from './pages/HistoryPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { NotePage } from './pages/NotePage.tsx';
import { NotesListPage } from './pages/NotesListPage.tsx';
import { SessionPage } from './pages/SessionPage.tsx';
import { SummaryPage } from './pages/SummaryPage.tsx';
import { WhiteboardPage } from './pages/WhiteboardPage.tsx';

export function App() {
  return (
    <div className="app">
      <TopBar />
      <main>
        <Routes>
          <Route path="/" element={<HomePage />} />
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
