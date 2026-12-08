export function isMacPlatform(): boolean {
  const p = typeof navigator === 'undefined' ? '' : navigator.platform || navigator.userAgent || '';
  return /Mac|iPhone|iPad/.test(p);
}

export function runShortcutLabel(): string {
  return isMacPlatform() ? '⌘↵' : 'Ctrl+Enter';
}

export function runShortcutKeys(): string {
  return isMacPlatform() ? 'Meta+Enter' : 'Control+Enter';
}
