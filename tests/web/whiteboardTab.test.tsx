import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { SessionRecord, SessionView } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { SessionPage } from '../../web/src/pages/SessionPage.tsx';
import { WhiteboardPage } from '../../web/src/pages/WhiteboardPage.tsx';

vi.mock('../../web/src/components/RtlEditor.tsx', () => ({ RtlEditor: () => null }));
// The whiteboard editor pulls in excalidraw, which does not load under jsdom.
vi.mock('../../web/src/components/WhiteboardPhase.tsx', () => ({ WhiteboardPhase: () => null }));

const ID = '2026-12-07T100000_mini';
const view = (phase: string) =>
  ({
    state: {
      id: ID, problemId: 'mini', phase, events: [],
      whiteboard: { round: 2, revealedPoints: [], visibleHints: [] },
      rtl: { attempts: 0, passed: false, lintWarnings: [] },
      followups: [],
    },
    problem: { meta: { id: 'mini', title: 'Mini FIFO', difficulty: 'easy', tags: [], companies: [], suggestedMinutes: 30, topModule: 'm' }, statement: 'STATEMENT-TEXT', followupCount: 0 },
    times: { byPhase: {}, totalActiveMs: 0, overtime: false, pausedForAi: false, computedAt: 0 },
    scores: { followups: [] },
  }) as unknown as SessionView;

const record: SessionRecord = {
  whiteboard: [
    { round: 1, image: 'whiteboard-r1.png', ports: 'PORTS-1', tradeoffs: 'TRADEOFFS-1', outcome: { kind: 'hints', hints: ['h'], appealed: false } },
    { round: 2, image: 'whiteboard-r2.png', ports: 'PORTS-2', tradeoffs: 'TRADEOFFS-2', outcome: { kind: 'passed' } },
  ],
  rtl: [],
  followups: [],
};

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/session/:id" element={<SessionPage />} />
        <Route path="/session/:id/whiteboard" element={<WhiteboardPage />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(api, 'heartbeat').mockResolvedValue({ away: false });
});
afterEach(() => vi.restoreAllMocks());

describe('Whiteboard tab', () => {
  it('the RTL phase shows Problem and Whiteboard tabs, and Whiteboard shows the last round', async () => {
    vi.spyOn(api, 'getSession').mockResolvedValue(view('rtl'));
    vi.spyOn(api, 'record').mockResolvedValue(record);
    renderAt(`/session/${ID}`);
    const problemTab = await screen.findByRole('tab', { name: 'Problem' });
    expect(problemTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('STATEMENT-TEXT')).toBeTruthy();
    await userEvent.click(screen.getByRole('tab', { name: 'Whiteboard' }));
    const img = await screen.findByRole('img', { name: 'Whiteboard, round 2' });
    expect(img.getAttribute('src')).toMatch(/\/files\/whiteboard-r2\.png$/);
    expect(screen.getByText('PORTS-2')).toBeTruthy();
    expect(screen.getByText('TRADEOFFS-2')).toBeTruthy();
    expect(screen.queryByText('STATEMENT-TEXT')).toBeNull();
    const link = screen.getByRole('link', { name: 'Open in new tab' });
    expect(link.getAttribute('href')).toBe(`/session/${ID}/whiteboard`);
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('loads the record once, however often the tabs are switched', async () => {
    vi.spyOn(api, 'getSession').mockResolvedValue(view('rtl'));
    const load = vi.spyOn(api, 'record').mockResolvedValue(record);
    renderAt(`/session/${ID}`);
    const wbTab = await screen.findByRole('tab', { name: 'Whiteboard' });
    await userEvent.click(wbTab);
    await screen.findByText('PORTS-2');
    await userEvent.click(screen.getByRole('tab', { name: 'Problem' }));
    expect(screen.getByText('STATEMENT-TEXT')).toBeTruthy();
    await userEvent.click(wbTab);
    expect(screen.getByText('PORTS-2')).toBeTruthy();
    expect(screen.queryByText('Loading whiteboard…')).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('the whiteboard phase has no tabs', async () => {
    vi.spyOn(api, 'getSession').mockResolvedValue(view('whiteboard'));
    renderAt(`/session/${ID}`);
    await screen.findByText('STATEMENT-TEXT');
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('shows the error when the record cannot load', async () => {
    vi.spyOn(api, 'getSession').mockResolvedValue(view('review'));
    vi.spyOn(api, 'record').mockRejectedValue(new Error('boom'));
    renderAt(`/session/${ID}`);
    await userEvent.click(await screen.findByRole('tab', { name: 'Whiteboard' }));
    expect(await screen.findByText('boom')).toBeTruthy();
  });

  it('says so when no whiteboard was submitted', async () => {
    vi.spyOn(api, 'getSession').mockResolvedValue(view('rtl'));
    vi.spyOn(api, 'record').mockResolvedValue({ ...record, whiteboard: [] });
    renderAt(`/session/${ID}`);
    await userEvent.click(await screen.findByRole('tab', { name: 'Whiteboard' }));
    expect(await screen.findByText('No whiteboard was submitted.')).toBeTruthy();
  });
});

describe('standalone whiteboard page', () => {
  it('shows the title and the last round, and sends no heartbeat', async () => {
    vi.spyOn(api, 'getSession').mockResolvedValue(view('rtl'));
    vi.spyOn(api, 'record').mockResolvedValue(record);
    renderAt(`/session/${ID}/whiteboard`);
    expect(await screen.findByRole('heading', { name: 'Mini FIFO: whiteboard' })).toBeTruthy();
    expect(await screen.findByRole('img', { name: 'Whiteboard, round 2' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Open in new tab' })).toBeNull();
    expect(api.heartbeat).not.toHaveBeenCalled();
  });
});
