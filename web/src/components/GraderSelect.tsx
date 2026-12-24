import { useEffect, useState } from 'react';
import type { GraderChoice, GraderInfo, GraderModel } from '../../../shared/types.ts';
import { api } from '../api.ts';

const PROVIDER_NAME = { self: 'No AI', claude: 'Claude', codex: 'Codex' } as const;
const keyOf = (c: GraderChoice) => `${c.provider}:${c.model}`;
function parseKey(key: string): GraderChoice {
  const i = key.indexOf(':');
  return { provider: key.slice(0, i) as GraderChoice['provider'], model: key.slice(i + 1) };
}
const optionText = (m: GraderModel) => `${PROVIDER_NAME[m.provider]} · ${m.label}`;

/** Top-bar dropdown: who grades the whiteboard, the code review and discussion answers, the user or a model. */
export function GraderSelect({ onGraderChange }: { onGraderChange?: () => void }) {
  const [info, setInfo] = useState<GraderInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.grader().then(setInfo, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  if (!info) return error ? <span className="grader-error" role="alert">Grader unavailable: {error}</span> : null;

  const current = keyOf(info.current);
  const offered = info.models.some((m) => keyOf(m) === current);
  const group = (provider: GraderChoice['provider']) => info.models.filter((m) => m.provider === provider);
  const codex = group('codex');

  const choose = async (key: string) => {
    setSaving(true);
    setError(null);
    try {
      setInfo(await api.chooseGrader(parseKey(key)));
      onGraderChange?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <label className="grader">
        Grader
        <select value={current} disabled={saving} onChange={(e) => void choose(e.target.value)}>
          {!offered && (
            <option value={current}>
              {PROVIDER_NAME[info.current.provider]} · {info.current.model} (unavailable)
            </option>
          )}
          {group('self').map((m) => (
            <option key={keyOf(m)} value={keyOf(m)}>{m.label}</option>
          ))}
          <optgroup label="Claude">
            {group('claude').map((m) => (
              <option key={keyOf(m)} value={keyOf(m)}>{optionText(m)}</option>
            ))}
          </optgroup>
          <optgroup label="Codex">
            {codex.length > 0 ? (
              codex.map((m) => (
                <option key={keyOf(m)} value={keyOf(m)}>{optionText(m)}</option>
              ))
            ) : (
              <option value="codex:" disabled>No Codex models found</option>
            )}
          </optgroup>
        </select>
      </label>
      {error && <span className="grader-error" role="alert">{error}</span>}
    </>
  );
}
