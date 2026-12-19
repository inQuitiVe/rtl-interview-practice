import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { NoteSummary } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { NotesListPage } from '../../web/src/pages/NotesListPage.tsx';

const NOW = new Date(2026, 11, 19, 12).getTime();
const N = (slug: string, title: string, category: string, tags: string[], daysAgo: number): NoteSummary => ({
  slug,
  title,
  category,
  tags,
  updated: new Date(NOW - daysAgo * 86_400_000).toISOString(),
});
const MUX = N('glitch-free-mux', 'Glitch Free Mux', 'RTL Design', ['clocking', 'cdc'], 0);
const UPF = N('upf-basics', 'UPF Basics', 'Low Power', [], 3);

const page = () =>
  render(
    <MemoryRouter initialEntries={['/notes']}>
      <Routes>
        <Route path="/notes" element={<NotesListPage />} />
        <Route path="/notes/:slug" element={<p>note page</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('lists notes with category, tags and when edited', async () => {
  vi.spyOn(api, 'listNotes').mockResolvedValue([MUX, UPF]);
  page();
  const mux = await screen.findByRole('article', { name: 'Glitch Free Mux' });
  expect(mux.textContent).toContain('RTL Design');
  expect(mux.textContent).toContain('clocking');
  expect(mux.textContent).toContain('cdc');
  expect(mux.textContent).toContain('edited today');
  expect(within(mux).getByRole('link', { name: 'Glitch Free Mux' }).getAttribute('href')).toBe('/notes/glitch-free-mux');
  expect(screen.getByRole('article', { name: 'UPF Basics' }).textContent).toContain('edited 3 days ago');
});

it('filters by category', async () => {
  vi.spyOn(api, 'listNotes').mockResolvedValue([MUX, UPF]);
  page();
  await screen.findByRole('article', { name: 'Glitch Free Mux' });
  const filter = screen.getByRole('combobox', { name: 'Filter by category' });
  expect([...filter.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['All', 'Low Power', 'RTL Design']);
  await userEvent.selectOptions(filter, 'Low Power');
  expect(screen.queryByRole('article', { name: 'Glitch Free Mux' })).toBeNull();
  expect(screen.getByRole('article', { name: 'UPF Basics' })).toBeTruthy();
});

it('creates a note and opens it', async () => {
  vi.spyOn(api, 'listNotes').mockResolvedValue([]);
  const create = vi.spyOn(api, 'createNote').mockResolvedValue({ slug: 'new-one' });
  page();
  await userEvent.type(await screen.findByRole('textbox', { name: 'Title' }), 'New One');
  await userEvent.type(screen.getByRole('combobox', { name: 'Category' }), 'RTL Design');
  await userEvent.click(screen.getByRole('button', { name: 'Create' }));
  expect(create).toHaveBeenCalledWith('New One', 'RTL Design');
  expect(await screen.findByText('note page')).toBeTruthy();
});

it('shows why a note could not be created', async () => {
  vi.spyOn(api, 'listNotes').mockResolvedValue([]);
  vi.spyOn(api, 'createNote').mockRejectedValue(new Error('The title needs at least one letter or digit'));
  page();
  await userEvent.type(await screen.findByRole('textbox', { name: 'Title' }), '***');
  await userEvent.type(screen.getByRole('combobox', { name: 'Category' }), 'C');
  await userEvent.click(screen.getByRole('button', { name: 'Create' }));
  expect(await screen.findByText('The title needs at least one letter or digit')).toBeTruthy();
});

it('suggests existing categories', async () => {
  vi.spyOn(api, 'listNotes').mockResolvedValue([MUX, UPF]);
  const { container } = page();
  await screen.findByRole('article', { name: 'Glitch Free Mux' });
  const datalist = container.querySelector('datalist');
  expect([...(datalist?.querySelectorAll('option') ?? [])].map((o) => o.getAttribute('value'))).toEqual(['Low Power', 'RTL Design']);
});

it('shows an empty state', async () => {
  vi.spyOn(api, 'listNotes').mockResolvedValue([]);
  page();
  expect(await screen.findByText(/No notes yet/)).toBeTruthy();
});
