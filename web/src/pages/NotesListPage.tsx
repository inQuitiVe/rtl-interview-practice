import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { NoteSummary } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { categoriesOf } from '../lib/notes.ts';
import { relativeDay } from '../lib/relativeDay.ts';

/** Free notes: a drawing and a piece of code kept together, without grading. */
export function NotesListPage() {
  const navigate = useNavigate();
  const [notes, setNotes] = useState<NoteSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api.listNotes().then(
      (list) => active && setNotes(list),
      (e: unknown) => active && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      active = false;
    };
  }, []);

  const categories = categoriesOf(notes ?? []);
  const shown = (notes ?? []).filter((n) => !filter || n.category === filter);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    try {
      const { slug } = await api.createNote(title, category);
      navigate(`/notes/${encodeURIComponent(slug)}`);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : String(err));
      setCreating(false);
    }
  };

  return (
    <section className="notes-page">
      <h1>Notes</h1>
      <p className="muted">Draw it, write the code, keep it. No grading; Save version puts a note on GitHub.</p>

      <form className="note-new" aria-label="New note" onSubmit={create}>
        <label>
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} />
        </label>
        <label>
          Category
          <input value={category} onChange={(e) => setCategory(e.target.value)} list="note-categories" required maxLength={40} />
        </label>
        <datalist id="note-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <button type="submit" disabled={creating}>
          Create
        </button>
        {createError && <p className="error">{createError}</p>}
      </form>

      {error ? (
        <p className="error">{error}</p>
      ) : !notes ? (
        <p>Loading…</p>
      ) : notes.length === 0 ? (
        <p className="muted">No notes yet. A note keeps a drawing and a piece of code together; create one above.</p>
      ) : (
        <>
          <label className="note-filter">
            Filter by category
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">All</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <div className="card-grid">
            {shown.map((n) => (
              <article key={n.slug} className="problem-card note-card" aria-label={n.title}>
                <h3>
                  <Link to={`/notes/${encodeURIComponent(n.slug)}`}>{n.title}</Link>
                </h3>
                <span className="card-attempts">{n.category}</span>
                {n.tags.length > 0 && (
                  <div className="card-tags">
                    {n.tags.map((t) => (
                      <span key={t} className="tag">
                        {t}
                      </span>
                    ))}
                  </div>
                )}
                <span className="card-stats">edited {relativeDay(n.updated, Date.now())}</span>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
