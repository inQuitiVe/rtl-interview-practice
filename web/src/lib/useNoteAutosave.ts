import { useCallback, useEffect, useRef, useState } from 'react';
import type { NoteUpdate } from '../../../shared/types.ts';
import { api } from '../api.ts';

export type SaveStatus = 'saved' | 'saving' | { error: string };

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Saves a note's edits to disk: changes are merged and sent once `delayMs` passes without another.
 * A failed save keeps its fields, so the next change (or flush) sends them again.
 */
export function useNoteAutosave(slug: string, delayMs = 1500) {
  const [status, setStatus] = useState<SaveStatus>('saved');
  const pending = useRef<NoteUpdate>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The save in flight; it never rejects, so the next one can always chain on it.
  const inflight = useRef<Promise<void>>(Promise.resolve());

  /** Sends what is pending; the promise rejects when that save fails. */
  const send = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (Object.keys(pending.current).length === 0) return inflight.current;
    setStatus('saving');
    // Take what is pending only once the save before it has settled: a failed save merges its
    // fields back into pending, so this one then sends them under any newer values.
    let patch: NoteUpdate = {};
    const run = inflight.current.then(() => {
      patch = pending.current;
      pending.current = {};
      return Object.keys(patch).length === 0 ? undefined : api.saveNote(slug, patch);
    });
    inflight.current = run.then(
      () => {
        if (Object.keys(pending.current).length === 0) setStatus('saved');
      },
      (e: unknown) => {
        pending.current = { ...patch, ...pending.current };
        setStatus({ error: messageOf(e) });
      },
    );
    return run.then(() => undefined);
  }, [slug]);

  const change = useCallback(
    (patch: NoteUpdate) => {
      pending.current = { ...pending.current, ...patch };
      setStatus('saving');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void send().catch(() => {}), delayMs);
    },
    [send, delayMs],
  );

  /** Waits for the save in flight, then sends anything still pending; rejects if that fails. */
  const flush = useCallback(async () => {
    await inflight.current;
    await send();
  }, [send]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') void send().catch(() => {});
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      void send().catch(() => {});
    };
  }, [send]);

  return { status, change, flush };
}
