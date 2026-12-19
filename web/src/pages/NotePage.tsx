import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { NoteContent, NoteLint } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { LintWarnings } from '../components/LintWarnings.tsx';
import { RtlEditor } from '../components/RtlEditor.tsx';
import { Whiteboard, exportPngBase64, sceneJson, toSceneData } from '../components/Whiteboard.tsx';
import { Markdown } from '../lib/markdown.tsx';
import { versionMessage } from '../lib/notes.ts';
import { useNoteAutosave, type SaveStatus } from '../lib/useNoteAutosave.ts';

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));
const parseTags = (text: string) => text.split(',').map((t) => t.trim()).filter(Boolean);

/** Why the server would reject these tags, or undefined when it would take them (limits match server/notes/store.ts). */
const tagProblem = (tags: string[]) =>
  tags.length > 10
    ? 'At most 10 tags; this list is not saved.'
    : tags.some((t) => t.length > 30)
      ? 'A tag is at most 30 characters; this list is not saved.'
      : undefined;
const statusText = (s: SaveStatus) => (s === 'saved' ? 'Saved' : s === 'saving' ? 'Saving…' : `Not saved: ${s.error}`);

interface SceneElement { id: string; version: number; isDeleted?: boolean }
/**
 * What the drawing is, ignoring the view: Excalidraw calls onChange on scroll, zoom and selection
 * too, and every edit bumps an element's version.
 */
const sceneKey = (elements: readonly SceneElement[] | undefined): string =>
  (elements ?? [])
    .filter((e) => !e.isDeleted)
    .map((e) => `${e.id}:${e.version}`)
    .join(',');

/** One free note: text, a drawing and code, saved as you go. */
export function NotePage() {
  const { slug = '' } = useParams();
  const [loaded, setLoaded] = useState<NoteContent | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [tags, setTags] = useState('');
  const [tagError, setTagError] = useState<string>();
  const [note, setNote] = useState('');
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState(false);
  const [lint, setLint] = useState<NoteLint | null>(null);
  const [lintError, setLintError] = useState<string | null>(null);
  const [linting, setLinting] = useState(false);
  const [versioning, setVersioning] = useState(false);
  const [versionNote, setVersionNote] = useState<string | null>(null);
  const excalidraw = useRef<ExcalidrawImperativeAPI | null>(null);
  const lastSceneKey = useRef('');
  const codeRef = useRef('');
  codeRef.current = code;
  const autosave = useNoteAutosave(slug);

  useEffect(() => {
    let active = true;
    setLoaded(null);
    setLoadError(null);
    api.getNote(slug).then(
      (n) => {
        if (!active) return;
        setTitle(n.meta.title);
        setCategory(n.meta.category);
        setTags(n.meta.tags.join(', '));
        setNote(n.note);
        setCode(n.code);
        lastSceneKey.current = sceneKey((toSceneData(n.scene)?.elements ?? []) as SceneElement[]);
        setLoaded(n);
      },
      (e: unknown) => active && setLoadError(messageOf(e)),
    );
    return () => {
      active = false;
    };
  }, [slug]);

  const initialScene = useMemo(() => (loaded ? toSceneData(loaded.scene) : null), [loaded]);

  const onSceneChange = () => {
    const board = excalidraw.current;
    if (!board) return;
    const key = sceneKey(board.getSceneElements() as readonly SceneElement[]);
    if (key === lastSceneKey.current) return;
    lastSceneKey.current = key;
    autosave.change({ scene: sceneJson(board) });
  };

  const runLint = async () => {
    setLinting(true);
    setLintError(null);
    try {
      setLint(await api.lintNote(slug, codeRef.current));
    } catch (e) {
      setLintError(messageOf(e));
    } finally {
      setLinting(false);
    }
  };

  const saveVersion = async () => {
    setVersioning(true);
    setVersionNote(null);
    try {
      try {
        await autosave.flush();
      } catch (e) {
        setVersionNote(`No version was saved: ${messageOf(e)}`);
        return;
      }
      const board = excalidraw.current;
      if (!board) {
        setVersionNote('The whiteboard is still loading; try again in a moment.');
        return;
      }
      const png = await exportPngBase64(board);
      setVersionNote(versionMessage(await api.saveNoteVersion(slug, png)));
    } catch (e) {
      setVersionNote(`Save version failed: ${messageOf(e)}`);
    } finally {
      setVersioning(false);
    }
  };

  if (loadError)
    return (
      <section className="note-page">
        <p className="error">{loadError}</p>
        <Link to="/notes">Back to notes</Link>
      </section>
    );
  if (!loaded) return <p>Loading…</p>;

  return (
    <section className="note-page">
      <div className="note-head">
        <label className="note-title">
          Title
          <input
            value={title}
            maxLength={120}
            onChange={(e) => {
              setTitle(e.target.value);
              if (e.target.value.trim()) autosave.change({ title: e.target.value });
            }}
          />
        </label>
        <label>
          Category
          <input
            value={category}
            maxLength={40}
            onChange={(e) => {
              setCategory(e.target.value);
              if (e.target.value.trim()) autosave.change({ category: e.target.value });
            }}
          />
        </label>
        <label>
          Tags
          <input
            value={tags}
            placeholder="comma, separated"
            aria-invalid={tagError !== undefined}
            aria-describedby={tagError ? 'note-tags-error' : undefined}
            onChange={(e) => {
              setTags(e.target.value);
              const list = parseTags(e.target.value);
              const problem = tagProblem(list);
              setTagError(problem);
              // A list the server would reject is not sent: it would hold back every other edit.
              if (!problem) autosave.change({ tags: list });
            }}
          />
        </label>
        {tagError && (
          <span id="note-tags-error" className="error note-tag-error">
            {tagError}
          </span>
        )}
        <div className="note-actions">
          <span role="status" className={typeof autosave.status === 'object' ? 'error' : 'muted'}>
            {statusText(autosave.status)}
          </span>
          <button type="button" onClick={() => void runLint()} disabled={linting}>
            Lint
          </button>
          <button type="button" onClick={() => void saveVersion()} disabled={versioning}>
            Save version
          </button>
        </div>
      </div>
      {versionNote && <p className="note-version">{versionNote}</p>}

      <div className="note-text">
        <div className="note-text-tabs">
          <button type="button" className="chip" aria-pressed={!preview} onClick={() => setPreview(false)}>
            Edit
          </button>
          <button type="button" className="chip" aria-pressed={preview} onClick={() => setPreview(true)}>
            Preview
          </button>
        </div>
        {preview ? (
          <div className="note-preview">
            <Markdown text={note} />
          </div>
        ) : (
          <textarea
            aria-label="Note"
            value={note}
            rows={6}
            onChange={(e) => {
              setNote(e.target.value);
              autosave.change({ note: e.target.value });
            }}
          />
        )}
      </div>

      <div className="note-work">
        <div className="note-board">
          <Whiteboard initialScene={initialScene} onReady={(board) => (excalidraw.current = board)} onChange={onSceneChange} />
        </div>
        <div className="note-code">
          <RtlEditor
            value={code}
            height="60vh"
            onChange={(v) => {
              setCode(v);
              autosave.change({ code: v });
            }}
            onRun={() => void runLint()}
          />
          {lintError && <p className="error">{lintError}</p>}
          {lint && (
            <div className="note-lint">
              {lint.errors.length > 0 && (
                <div>
                  <h3>Verilator lint errors</h3>
                  <ul className="lint">
                    {lint.errors.map((e, i) => (
                      <li key={i}>
                        <code>{e}</code>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <LintWarnings warnings={lint.warnings} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
