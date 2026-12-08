// Unsent work is kept in localStorage so a reload or a closed tab loses nothing.
// Storage can be unavailable (private mode, quota); drafts are a convenience, so failures are ignored.
export type DraftKey = 'scene' | 'ports' | 'tradeoffs' | 'rtl' | `followup-${number}` | `followup-${number}-notes`;

const keyOf = (sessionId: string, key: DraftKey) => `rtl-practice:draft:${sessionId}:${key}`;

export function saveDraft(sessionId: string, key: DraftKey, value: string): void {
  try {
    localStorage.setItem(keyOf(sessionId, key), value);
  } catch {
    // ignored: see above
  }
}

export function loadDraft(sessionId: string, key: DraftKey): string | null {
  try {
    return localStorage.getItem(keyOf(sessionId, key));
  } catch {
    return null;
  }
}
