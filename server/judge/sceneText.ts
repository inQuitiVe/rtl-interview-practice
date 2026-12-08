type El = { id?: unknown; type?: unknown; isDeleted?: unknown; text?: unknown; originalText?: unknown; containerId?: unknown; startBinding?: { elementId?: unknown } | null; endBinding?: { elementId?: unknown } | null };

const oneLine = (s: string): string => s.replace(/\s*\n\s*/g, ' / ').trim();

/**
 * Turns an Excalidraw scene into plain text for the whiteboard grader:
 * labelled shapes, connections ("A -> B [label]"), and free-standing text. Deleted elements are skipped.
 */
export function extractSceneText(scene: unknown): string {
  const raw: unknown = Array.isArray(scene) ? scene : (scene as { elements?: unknown } | null)?.elements;
  if (!Array.isArray(raw)) return '';
  const els = raw.filter((e): e is El => !!e && typeof e === 'object' && !(e as El).isDeleted);
  const byId = new Map(els.map((e) => [String(e.id), e]));
  const textOf = (e: El): string => oneLine(String(e.text ?? e.originalText ?? ''));

  const labels = new Map<string, string>();
  for (const e of els) {
    if (e.type !== 'text' || typeof e.containerId !== 'string' || !byId.has(e.containerId)) continue;
    const t = textOf(e);
    if (t) labels.set(e.containerId, labels.has(e.containerId) ? `${labels.get(e.containerId)} / ${t}` : t);
  }
  const nameOf = (id: unknown): string => {
    const el = typeof id === 'string' ? byId.get(id) : undefined;
    if (!el) return '(nothing)';
    return labels.get(String(el.id)) ?? (el.type === 'text' ? textOf(el) : `(unlabeled ${String(el.type)})`);
  };

  const shapes: string[] = [];
  const connections: string[] = [];
  const free: string[] = [];
  for (const e of els) {
    const id = String(e.id);
    if (e.type === 'arrow' || (e.type === 'line' && (e.startBinding || e.endBinding))) {
      const label = labels.get(id);
      connections.push(`- ${nameOf(e.startBinding?.elementId)} -> ${nameOf(e.endBinding?.elementId)}${label ? ` [${label}]` : ''}`);
    } else if (e.type === 'text') {
      if (e.containerId == null && textOf(e)) free.push(`- ${textOf(e)}`);
    } else if (labels.has(id)) {
      shapes.push(`- ${labels.get(id)} (${String(e.type)})`);
    }
  }

  const sections: string[] = [];
  if (shapes.length) sections.push(['Shapes:', ...shapes].join('\n'));
  if (connections.length) sections.push(['Connections:', ...connections].join('\n'));
  if (free.length) sections.push(['Free text:', ...free].join('\n'));
  return sections.join('\n');
}
