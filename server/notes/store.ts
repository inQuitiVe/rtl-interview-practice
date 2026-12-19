import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NoteContent, NoteMeta, NoteSummary, NoteUpdate } from '../../shared/types.ts';
import { NotFoundError, ValidationError } from '../sessions/engine.ts';

/** A note's folder name. Checked before any path is built from it. */
export const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;
const SLUG_MAX = 60;

export const EMPTY_SCENE = '{"type":"excalidraw","version":2,"source":"rtl-practice","elements":[],"appState":{},"files":{}}';
export const NOTE_TEMPLATE = '## Problem\n\n\n## Notes\n';

const TITLE_MAX = 120;
const CATEGORY_MAX = 40;
const TAGS_MAX = 10;
const TAG_MAX = 30;

/** The user's files; the app writes them on every autosave. */
export const USER_FILES = { meta: 'meta.json', note: 'note.md', scene: 'board.excalidraw', code: 'code.sv' } as const;

const trimDashes = (s: string) => s.replace(/^-+|-+$/g, '');

/** Lowercase, runs of other characters become '-', at most 60 characters; '' when nothing is usable. */
export function slugify(title: string): string {
  return trimDashes(trimDashes(title.toLowerCase().replace(/[^a-z0-9]+/g, '-')).slice(0, SLUG_MAX));
}

export interface NotesStore {
  list(): NoteSummary[];
  create(input: { title: string; category: string }): { slug: string };
  read(slug: string): NoteContent;
  update(slug: string, patch: NoteUpdate): { updated: string };
}

function text(value: unknown, what: string, max: number): string {
  if (typeof value !== 'string') throw new ValidationError(`${what} must be text`);
  const t = value.trim();
  if (!t) throw new ValidationError(`${what} is required`);
  if (t.length > max) throw new ValidationError(`${what} is longer than ${max} characters`);
  return t;
}

function tagsOf(value: unknown): string[] {
  if (!Array.isArray(value)) throw new ValidationError('Tags must be a list');
  if (value.length > TAGS_MAX) throw new ValidationError(`At most ${TAGS_MAX} tags`);
  return value.map((t) => text(t, 'A tag', TAG_MAX));
}

function body(value: unknown, what: string): string {
  if (typeof value !== 'string') throw new ValidationError(`${what} must be text`);
  return value;
}

const gitIgnored = (path: string): boolean => spawnSync('git', ['check-ignore', '-q', path], { cwd: process.cwd() }).status === 0;

export function createNotesStore(opts: { dir: string; now: () => number; isIgnored?: (path: string) => boolean }): NotesStore {
  const { dir, now } = opts;
  const isIgnored = opts.isIgnored ?? gitIgnored;
  const stamp = () => new Date(now()).toISOString();

  const folderOf = (slug: string): string => {
    if (typeof slug !== 'string' || !SLUG.test(slug)) throw new ValidationError('Invalid note name');
    const folder = join(dir, slug);
    if (!existsSync(join(folder, USER_FILES.meta))) throw new NotFoundError(`No note named ${slug}`);
    return folder;
  };
  const readMeta = (folder: string): NoteMeta => JSON.parse(readFileSync(join(folder, USER_FILES.meta), 'utf8')) as NoteMeta;
  const writeMeta = (folder: string, meta: NoteMeta) => writeFileSync(join(folder, USER_FILES.meta), `${JSON.stringify(meta, null, 2)}\n`);

  const freeSlug = (base: string): string => {
    const taken = (s: string) => existsSync(join(dir, s)) || isIgnored(join(dir, s, USER_FILES.meta));
    if (!taken(base)) return base;
    for (let n = 2; ; n++) {
      const suffix = `-${n}`;
      const s = `${trimDashes(base.slice(0, SLUG_MAX - suffix.length))}${suffix}`;
      if (!taken(s)) return s;
    }
  };

  return {
    list() {
      if (!existsSync(dir)) return [];
      const out: NoteSummary[] = [];
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (!e.isDirectory() || !SLUG.test(e.name)) continue;
        try {
          const m = readMeta(join(dir, e.name));
          out.push({ slug: e.name, title: m.title, category: m.category, tags: m.tags ?? [], updated: m.updated });
        } catch {
          // a folder without a readable meta.json is not a note
        }
      }
      return out.sort((a, b) => (a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : a.slug.localeCompare(b.slug)));
    },

    create(input) {
      const title = text(input.title, 'The title', TITLE_MAX);
      const category = text(input.category, 'The category', CATEGORY_MAX);
      const base = slugify(title);
      if (!base) throw new ValidationError('The title needs at least one letter or digit');
      const slug = freeSlug(base);
      const folder = join(dir, slug);
      mkdirSync(folder, { recursive: true });
      const at = stamp();
      writeMeta(folder, { title, category, tags: [], created: at, updated: at });
      writeFileSync(join(folder, USER_FILES.note), NOTE_TEMPLATE);
      writeFileSync(join(folder, USER_FILES.scene), EMPTY_SCENE);
      writeFileSync(join(folder, USER_FILES.code), '');
      return { slug };
    },

    read(slug) {
      const folder = folderOf(slug);
      const file = (name: string) => readFileSync(join(folder, name), 'utf8');
      return { meta: readMeta(folder), note: file(USER_FILES.note), scene: file(USER_FILES.scene), code: file(USER_FILES.code) };
    },

    update(slug, patch) {
      const folder = folderOf(slug);
      // Check everything before writing anything, so a bad field leaves the note as it was.
      const meta = readMeta(folder);
      if (patch.title !== undefined) meta.title = text(patch.title, 'The title', TITLE_MAX);
      if (patch.category !== undefined) meta.category = text(patch.category, 'The category', CATEGORY_MAX);
      if (patch.tags !== undefined) meta.tags = tagsOf(patch.tags);
      const files: [string, string][] = [];
      if (patch.note !== undefined) files.push([USER_FILES.note, body(patch.note, 'The note')]);
      if (patch.scene !== undefined) files.push([USER_FILES.scene, body(patch.scene, 'The drawing')]);
      if (patch.code !== undefined) files.push([USER_FILES.code, body(patch.code, 'The code')]);
      for (const [name, value] of files) writeFileSync(join(folder, name), value);
      meta.updated = stamp();
      writeMeta(folder, meta);
      return { updated: meta.updated };
    },
  };
}
