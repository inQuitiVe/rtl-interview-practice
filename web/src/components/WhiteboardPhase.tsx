import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import type { SessionView } from '../../../shared/types.ts';
import { api, ApiError } from '../api.ts';
import { loadDraft, saveDraft } from '../lib/drafts.ts';
import { DockActions } from './ActionDock.tsx';
import { HintPanel } from './HintPanel.tsx';
import { exportPngBase64, sceneJson, toSceneData, Whiteboard, type SceneData } from './Whiteboard.tsx';

interface Props { view: SessionView; onView: (v: SessionView) => void; setWaiting: (w: boolean) => void }

export function WhiteboardPhase({ view, onView, setWaiting }: Props) {
  const id = view.state.id;
  const [initialScene, setInitialScene] = useState<SceneData | null | undefined>(undefined); // undefined = still loading
  const [ports, setPorts] = useState('');
  const [tradeoffs, setTradeoffs] = useState('');
  const [pending, setPending] = useState<'submit' | 'appeal' | null>(null);
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null);
  const excalidraw = useRef<ExcalidrawImperativeAPI | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);

  // Restore unsent work: the local draft wins, then the last submitted round, then empty.
  useEffect(() => {
    let cancelled = false;
    // A scene draft without elements is no draft: an empty board cannot be submitted, and drafts saved that way would hide the last round.
    const saved = toSceneData(loadDraft(id, 'scene'));
    const draftScene = saved?.elements?.length ? saved : null;
    const draftPorts = loadDraft(id, 'ports');
    const draftTradeoffs = loadDraft(id, 'tradeoffs');
    const finish = (latest: { scene: unknown; ports: string; tradeoffs: string } | null) => {
      if (cancelled) return;
      setPorts(draftPorts ?? latest?.ports ?? '');
      setTradeoffs(draftTradeoffs ?? latest?.tradeoffs ?? '');
      setInitialScene(draftScene ?? toSceneData(latest?.scene));
    };
    if (draftScene && draftPorts !== null && draftTradeoffs !== null) finish(null);
    else api.latestWhiteboard(id).then(finish, () => finish(null));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const flushScene = useCallback(() => {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    if (excalidraw.current) saveDraft(id, 'scene', sceneJson(excalidraw.current));
  }, [id]);
  const onSceneChange = useCallback(() => {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(flushScene, 500);
  }, [flushScene]);
  // A layout effect: its cleanup runs before Excalidraw's componentWillUnmount empties the scene, a passive one runs after.
  useLayoutEffect(
    () => () => {
      if (saveTimer.current !== undefined) flushScene();
    },
    [flushScene],
  );

  // Reload after a conflict, or after a failed AI call: the server then keeps the clock paused, and the
  // reloaded view lets the timer show it.
  const reloadAfter = (e: unknown): Promise<void> =>
    e instanceof ApiError && (e.status === 409 || e.status === 502) ? api.getSession(id).then(onView, () => {}) : Promise.resolve();

  async function submit() {
    const ex = excalidraw.current;
    if (!ex) return;
    if (ex.getSceneElements().length === 0) {
      setError({ message: 'Draw your block diagram before submitting.', retry: false });
      return;
    }
    flushScene();
    setPending('submit');
    setError(null);
    if (!view.selfGraded) setWaiting(true);
    try {
      const pngBase64 = await exportPngBase64(ex);
      onView(await api.submitWhiteboard(id, { pngBase64, scene: JSON.parse(sceneJson(ex)), ports, tradeoffs }));
    } catch (e) {
      const aiFailed = e instanceof ApiError && e.status === 502;
      setError({ message: aiFailed ? 'AI grading failed' : (e as Error).message, retry: aiFailed });
      await reloadAfter(e);
    } finally {
      setPending(null);
      setWaiting(false);
    }
  }

  async function appeal() {
    if (!window.confirm('Appeal and move on to RTL? The session will be flagged as appealed.')) return;
    setPending('appeal');
    setError(null);
    try {
      onView(await api.appeal(id));
    } catch (e) {
      setError({ message: (e as Error).message, retry: false });
      void reloadAfter(e);
    } finally {
      setPending(null);
    }
  }

  const missing = !ports.trim() || !tradeoffs.trim();
  return (
    <div className="phase">
      <HintPanel wb={view.state.whiteboard} onAppeal={appeal} appealing={pending !== null} selfGraded={view.selfGraded} />
      {initialScene === undefined ? (
        <p>Loading whiteboard…</p>
      ) : (
        <Whiteboard initialScene={initialScene} onReady={(a) => (excalidraw.current = a)} onChange={onSceneChange} />
      )}
      <div className="fields">
        <label className="block">
          Ports
          <textarea
            className="mono"
            rows={7}
            value={ports}
            placeholder="Every port: direction, width, meaning"
            onChange={(e) => {
              setPorts(e.target.value);
              saveDraft(id, 'ports', e.target.value);
            }}
          />
        </label>
        <label className="block">
          Tradeoffs
          <textarea
            rows={7}
            value={tradeoffs}
            placeholder="The alternatives you considered and why you picked this one"
            onChange={(e) => {
              setTradeoffs(e.target.value);
              saveDraft(id, 'tradeoffs', e.target.value);
            }}
          />
        </label>
      </div>
      <DockActions>
        {missing && <span className="muted">Ports and Tradeoffs are both required.</span>}
        {error && (
          <span className="error">
            {error.message}
            {error.retry && (
              <>
                {' — '}
                <button className="secondary" onClick={submit} disabled={pending !== null}>Retry</button>
              </>
            )}
          </span>
        )}
        <button onClick={submit} disabled={pending !== null || initialScene === undefined || missing}>
          {view.selfGraded
            ? pending === 'submit' ? 'Saving…' : 'Check my plan'
            : pending === 'submit' ? 'Reviewing…' : 'Submit for review'}
        </button>
      </DockActions>
    </div>
  );
}
