import type { NoteSummary, NoteVersionResult } from '../../../shared/types.ts';

/** The categories in use, each once, sorted. */
export function categoriesOf(notes: NoteSummary[]): string[] {
  return [...new Set(notes.map((n) => n.category))].sort((a, b) => a.localeCompare(b));
}

/** What Save version did, in one line. */
export function versionMessage(r: NoteVersionResult): string {
  if (r.committed) {
    if (r.pushed) return 'Version saved and pushed';
    if (r.pushError) return `Version saved, but the push failed: ${r.pushError}`;
    return `Version saved on ${r.branch}; it goes to GitHub after that branch is merged into main`;
  }
  if (r.pushed) return 'Nothing changed since the last version; earlier versions pushed';
  if (r.pushError) return `Nothing changed since the last version, and the push failed: ${r.pushError}`;
  return 'Nothing changed since the last version';
}
