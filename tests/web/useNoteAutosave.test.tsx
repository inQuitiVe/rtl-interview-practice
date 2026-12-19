import { act, renderHook } from '@testing-library/react';
import { api } from '../../web/src/api.ts';
import { useNoteAutosave } from '../../web/src/lib/useNoteAutosave.ts';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('never resends a failed save over a later one that succeeded', async () => {
  vi.useFakeTimers();
  let failFirst: (e: Error) => void = () => {};
  const save = vi
    .spyOn(api, 'saveNote')
    .mockImplementationOnce(() => new Promise((_resolve, reject) => (failFirst = reject)))
    .mockResolvedValue({ updated: 'u' });
  const { result } = renderHook(() => useNoteAutosave('mux'));
  act(() => result.current.change({ code: 'a' }));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1500);
  });
  act(() => result.current.change({ code: 'ab' }));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1500);
  });
  await act(async () => {
    failFirst(new Error('server restarting'));
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(result.current.status).toBe('saved');
  act(() => result.current.change({ note: 'x' }));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1500);
  });
  expect(save.mock.calls.map((c) => c[1])).toEqual([{ code: 'a' }, { code: 'ab' }, { note: 'x' }]);
});
