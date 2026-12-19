import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { NoteContent } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { NotePage } from '../../web/src/pages/NotePage.tsx';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let editor: any;
vi.mock('../../web/src/components/RtlEditor.tsx', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  RtlEditor: (props: any) => {
    editor = props;
    return <textarea aria-label="Code" value={props.value} onChange={(e) => props.onChange(e.target.value)} />;
  },
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let board: any;
let elements: { id: string; version: number; isDeleted?: boolean }[] = [];
let sceneOut = '';
const fakeExcalidraw = { getSceneElements: () => elements };
vi.mock('../../web/src/components/Whiteboard.tsx', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Whiteboard: (props: any) => {
    board = props;
    return <div>whiteboard</div>;
  },
  sceneJson: () => sceneOut,
  exportPngBase64: async () => 'PNG',
  toSceneData: (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : v),
}));

const NOTE: NoteContent = {
  meta: { title: 'Glitch Free Mux', category: 'RTL Design', tags: ['clocking', 'cdc'], created: '2026-12-19T10:00:00.000Z', updated: '2026-12-19T10:00:00.000Z' },
  note: '## Problem\nSwitch clocks.\n',
  scene: '{"type":"excalidraw","elements":[],"appState":{},"files":{}}',
  code: 'module m;\nendmodule\n',
};

const page = async () => {
  render(
    <MemoryRouter initialEntries={['/notes/mux']}>
      <Routes>
        <Route path="/notes/:slug" element={<NotePage />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByDisplayValue('Glitch Free Mux');
  act(() => board.onReady(fakeExcalidraw));
};
const code = () => screen.getByRole('textbox', { name: 'Code' });
const status = () => screen.getByRole('status').textContent;

beforeEach(() => {
  elements = [];
  sceneOut = NOTE.scene;
  vi.spyOn(api, 'getNote').mockResolvedValue(NOTE);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('loads the note', async () => {
  await page();
  expect(screen.getByRole('textbox', { name: 'Category' })).toHaveProperty('value', 'RTL Design');
  expect(screen.getByRole('textbox', { name: 'Tags' })).toHaveProperty('value', 'clocking, cdc');
  expect(screen.getByRole('textbox', { name: 'Note' })).toHaveProperty('value', NOTE.note);
  expect(code()).toHaveProperty('value', NOTE.code);
  expect(api.getNote).toHaveBeenCalledWith('mux');
  expect(status()).toBe('Saved');
});

it('autosaves only what changed after the delay', async () => {
  const save = vi.spyOn(api, 'saveNote').mockResolvedValue({ updated: 'u' });
  await page();
  vi.useFakeTimers();
  fireEvent.change(code(), { target: { value: 'module x;' } });
  expect(status()).toBe('Saving…');
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1499);
  });
  expect(save).not.toHaveBeenCalled();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(save).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledWith('mux', { code: 'module x;' });
  expect(status()).toBe('Saved');
});

it('sends title, category and tags as fields', async () => {
  const save = vi.spyOn(api, 'saveNote').mockResolvedValue({ updated: 'u' });
  await page();
  vi.useFakeTimers();
  fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'New Title' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Tags' }), { target: { value: ' a, ,b ' } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1500);
  });
  expect(save).toHaveBeenCalledWith('mux', { title: 'New Title', tags: ['a', 'b'] });
});

it('never sends a tag list the server would reject, so other edits still save', async () => {
  const save = vi.spyOn(api, 'saveNote').mockResolvedValue({ updated: 'u' });
  await page();
  vi.useFakeTimers();
  const tags = () => screen.getByRole('textbox', { name: 'Tags' });
  fireEvent.change(tags(), { target: { value: Array.from({ length: 11 }, (_, i) => `t${i}`).join(', ') } });
  expect(screen.getByText('At most 10 tags; this list is not saved.')).toBeTruthy();
  fireEvent.change(code(), { target: { value: 'module x;' } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1500);
  });
  expect(save).toHaveBeenCalledWith('mux', { code: 'module x;' });
  fireEvent.change(tags(), { target: { value: 'x'.repeat(31) } });
  expect(screen.getByText('A tag is at most 30 characters; this list is not saved.')).toBeTruthy();
  fireEvent.change(tags(), { target: { value: 'ok' } });
  expect(screen.queryByText(/this list is not saved/)).toBeNull();
});

it('limits the title and category to the lengths the server accepts', async () => {
  await page();
  expect(screen.getByRole('textbox', { name: 'Title' })).toHaveProperty('maxLength', 120);
  expect(screen.getByRole('textbox', { name: 'Category' })).toHaveProperty('maxLength', 40);
});

it('ignores whiteboard changes that leave the scene the same', async () => {
  const save = vi.spyOn(api, 'saveNote').mockResolvedValue({ updated: 'u' });
  await page();
  vi.useFakeTimers();
  act(() => board.onChange());
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2000);
  });
  expect(save).not.toHaveBeenCalled();
  elements = [{ id: 'r', version: 1 }];
  sceneOut = '{"elements":[{"id":"r","version":1}]}';
  act(() => board.onChange());
  act(() => board.onChange());
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1500);
  });
  expect(save).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledWith('mux', { scene: sceneOut });
});

it('flushes pending edits before saving a version', async () => {
  const order: string[] = [];
  vi.spyOn(api, 'saveNote').mockImplementation(async (_slug, patch) => {
    order.push(`save ${JSON.stringify(patch)}`);
    return { updated: 'u' };
  });
  const version = vi.spyOn(api, 'saveNoteVersion').mockImplementation(async () => {
    order.push('version');
    return { committed: true, commit: 'c', branch: 'main', pushed: true };
  });
  await page();
  fireEvent.change(code(), { target: { value: 'module y;' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save version' }));
  expect(await screen.findByText('Version saved and pushed')).toBeTruthy();
  expect(order).toEqual(['save {"code":"module y;"}', 'version']);
  expect(version).toHaveBeenCalledWith('mux', 'PNG');
});

it('makes no version when the edits could not be saved', async () => {
  vi.spyOn(api, 'saveNote').mockRejectedValue(new Error('disk full'));
  const version = vi.spyOn(api, 'saveNoteVersion');
  await page();
  fireEvent.change(code(), { target: { value: 'module y;' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save version' }));
  expect(await screen.findByText(/No version was saved: disk full/)).toBeTruthy();
  expect(version).not.toHaveBeenCalled();
});

it('shows a save error and retries on the next change', async () => {
  const save = vi.spyOn(api, 'saveNote').mockRejectedValueOnce(new Error('disk full')).mockResolvedValue({ updated: 'u' });
  await page();
  vi.useFakeTimers();
  fireEvent.change(code(), { target: { value: 'a' } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1500);
  });
  expect(status()).toBe('Not saved: disk full');
  fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), { target: { value: 'text' } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1500);
  });
  expect(save).toHaveBeenLastCalledWith('mux', { code: 'a', note: 'text' });
  expect(status()).toBe('Saved');
});

it('lints the current code from the button and from the editor shortcut', async () => {
  const lint = vi.spyOn(api, 'lintNote').mockResolvedValue({ errors: ['%Error: code.sv:2:10: syntax error'], warnings: ['%Warning-UNUSED: x'] });
  await page();
  fireEvent.click(screen.getByRole('button', { name: 'Lint' }));
  expect(await screen.findByText('%Error: code.sv:2:10: syntax error')).toBeTruthy();
  expect(screen.getByText('%Warning-UNUSED: x')).toBeTruthy();
  expect(lint).toHaveBeenCalledWith('mux', NOTE.code);
  act(() => editor.onRun());
  expect(lint).toHaveBeenCalledTimes(2);
});

it('previews the note text', async () => {
  await page();
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
  expect(screen.getByRole('heading', { name: 'Problem' })).toBeTruthy();
  expect(screen.queryByRole('textbox', { name: 'Note' })).toBeNull();
});

it('shows a load error', async () => {
  vi.spyOn(api, 'getNote').mockRejectedValue(new Error('No note named mux'));
  render(
    <MemoryRouter initialEntries={['/notes/mux']}>
      <Routes>
        <Route path="/notes/:slug" element={<NotePage />} />
      </Routes>
    </MemoryRouter>,
  );
  expect(await screen.findByText('No note named mux')).toBeTruthy();
});
