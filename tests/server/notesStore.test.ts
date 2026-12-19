import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EMPTY_SCENE, NOTE_TEMPLATE, createNotesStore, slugify, type NotesStore } from '../../server/notes/store.ts';
import { NotFoundError, ValidationError } from '../../server/sessions/engine.ts';

const T0 = Date.parse('2026-12-19T10:00:00.000Z');
const iso = (t: number) => new Date(t).toISOString();

let clock = T0;
let dir: string;
let store: NotesStore;

beforeEach(() => {
  clock = T0;
  dir = join(mkdtempSync(join(tmpdir(), 'notes-store-')), 'notes');
  store = createNotesStore({ dir, now: () => clock, isIgnored: (p) => p.includes('/obj/') });
});

describe('slugify', () => {
  it('makes a lowercase, dash-separated slug', () => {
    expect(slugify('Round-Robin Arbiter (4 req)')).toBe('round-robin-arbiter-4-req');
  });
  it('returns an empty string when nothing is usable', () => {
    expect(slugify('  ***  ')).toBe('');
  });
  it('cuts long titles to 60 characters without a trailing dash', () => {
    const s = slugify(`${'ab '.repeat(33)}x`);
    expect(s.length).toBeLessThanOrEqual(60);
    expect(s.endsWith('-')).toBe(false);
  });
});

describe('notes store', () => {
  it('creates a note with the starting files', () => {
    expect(store.create({ title: 'Glitch Free Mux', category: 'RTL Design' })).toEqual({ slug: 'glitch-free-mux' });
    const n = store.read('glitch-free-mux');
    expect(n.note).toBe(NOTE_TEMPLATE);
    expect(n.code).toBe('');
    expect(n.scene).toBe(EMPTY_SCENE);
    expect(n.meta).toEqual({ title: 'Glitch Free Mux', category: 'RTL Design', tags: [], created: iso(T0), updated: iso(T0) });
  });

  it('adds a suffix when the folder exists or is ignored', () => {
    expect(store.create({ title: 'A B', category: 'C' }).slug).toBe('a-b');
    expect(store.create({ title: 'A B', category: 'C' }).slug).toBe('a-b-2');
    expect(store.create({ title: 'obj', category: 'C' }).slug).toBe('obj-2');
  });

  it('keeps a suffixed slug within 60 characters', () => {
    const title = 'x'.repeat(70);
    const first = store.create({ title, category: 'C' }).slug;
    const second = store.create({ title, category: 'C' }).slug;
    expect(first.length).toBe(60);
    expect(second.length).toBeLessThanOrEqual(60);
    expect(second.endsWith('-2')).toBe(true);
  });

  it('rejects bad input', () => {
    expect(() => store.create({ title: '***', category: 'C' })).toThrow(ValidationError);
    expect(() => store.create({ title: '   ', category: 'C' })).toThrow(ValidationError);
    expect(() => store.create({ title: 'T', category: '  ' })).toThrow(ValidationError);
    expect(() => store.create({ title: 't'.repeat(121), category: 'C' })).toThrow(ValidationError);
    expect(() => store.create({ title: 'T', category: 'c'.repeat(41) })).toThrow(ValidationError);
    const { slug } = store.create({ title: 'T', category: 'C' });
    expect(() => store.update(slug, { tags: Array.from({ length: 11 }, (_, i) => `t${i}`) })).toThrow(ValidationError);
    expect(() => store.update(slug, { tags: ['ok', '  '] })).toThrow(ValidationError);
    expect(() => store.update(slug, { tags: ['t'.repeat(31)] })).toThrow(ValidationError);
    expect(() => store.update(slug, { title: '  ' })).toThrow(ValidationError);
    expect(() => store.update(slug, { category: '' })).toThrow(ValidationError);
  });

  it('saves only the parts given and bumps updated', () => {
    const { slug } = store.create({ title: 'T', category: 'C' });
    clock = T0 + 60_000;
    expect(store.update(slug, { code: 'module m; endmodule' })).toEqual({ updated: iso(clock) });
    const n = store.read(slug);
    expect(n.code).toBe('module m; endmodule');
    expect(n.note).toBe(NOTE_TEMPLATE);
    expect(n.meta.updated).toBe(iso(clock));
    expect(n.meta.created).toBe(iso(T0));
  });

  it('saves the note text and the scene as given', () => {
    const { slug } = store.create({ title: 'T', category: 'C' });
    const scene = '{"type":"excalidraw","elements":[{"id":"r"}]}';
    store.update(slug, { note: '## Problem\nx', scene });
    const n = store.read(slug);
    expect(n.note).toBe('## Problem\nx');
    expect(n.scene).toBe(scene);
  });

  it('updates title, category and tags in meta without renaming the folder', () => {
    const { slug } = store.create({ title: 'Old', category: 'C' });
    store.update(slug, { title: ' New ', category: ' Low Power ', tags: [' cdc ', 'fifo'] });
    const n = store.read(slug);
    expect(n.meta).toMatchObject({ title: 'New', category: 'Low Power', tags: ['cdc', 'fifo'] });
    expect(slug).toBe('old');
    expect(store.list().map((s) => s.slug)).toEqual(['old']);
  });

  it('lists newest first and skips folders without a readable meta', () => {
    store.create({ title: 'One', category: 'C' });
    clock += 1000;
    store.create({ title: 'Two', category: 'D' });
    clock += 1000;
    store.create({ title: 'Three', category: 'C' });
    clock += 1000;
    store.update('one', { tags: ['x'] });
    mkdirSync(join(dir, 'broken'));
    writeFileSync(join(dir, 'broken', 'meta.json'), '{not json');
    mkdirSync(join(dir, 'empty'));
    expect(store.list()).toEqual([
      { slug: 'one', title: 'One', category: 'C', tags: ['x'], updated: iso(T0 + 3000) },
      { slug: 'three', title: 'Three', category: 'C', tags: [], updated: iso(T0 + 2000) },
      { slug: 'two', title: 'Two', category: 'D', tags: [], updated: iso(T0 + 1000) },
    ]);
  });

  it('lists nothing before the first note', () => {
    expect(store.list()).toEqual([]);
  });

  it('rejects unknown and bad slugs', () => {
    expect(() => store.read('nope')).toThrow(NotFoundError);
    expect(() => store.update('nope', {})).toThrow(NotFoundError);
    expect(() => store.read('../x')).toThrow(ValidationError);
    expect(() => store.read('A')).toThrow(ValidationError);
    expect(() => store.update('a/b', {})).toThrow(ValidationError);
  });
});
