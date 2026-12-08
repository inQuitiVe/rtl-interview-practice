import { useState } from 'react';
import type { SessionView, SimResult } from '../../../shared/types.ts';
import { api, ApiError } from '../api.ts';
import { loadDraft, saveDraft } from '../lib/drafts.ts';
import { RtlEditor } from './RtlEditor.tsx';
import { TestResults } from './TestResults.tsx';

interface Props { view: SessionView; onView: (v: SessionView) => void; lastSim: SimResult | null; onSim: (s: SimResult) => void }

const skeleton = (top: string) => `module ${top} (\n  // copy the interface from the problem statement\n);\n\nendmodule\n`;

export function RtlPhase({ view, onView, lastSim, onSim }: Props) {
  const id = view.state.id;
  const top = view.problem.meta.topModule;
  const [code, setCode] = useState(() => loadDraft(id, 'rtl') ?? skeleton(top));
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setRunning(true);
    setError(null);
    try {
      const r = await api.submitRtl(id, code);
      onSim(r.sim);
      onView(r.view);
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && e.status === 409) api.getSession(id).then(onView, () => {});
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="phase">
      <p className="muted">
        Implement <code>{top}</code>. A hidden testbench checks it. Run it as often as you need; the number of runs counts toward the score.
      </p>
      <RtlEditor
        value={code}
        onChange={(v) => {
          setCode(v);
          saveDraft(id, 'rtl', v);
        }}
      />
      <div className="actions">
        <button onClick={run} disabled={running || !code.trim()}>{running ? 'Running…' : 'Run testbench'}</button>
        <span className="muted">Runs so far: {view.state.rtl.attempts}</span>
        {error && <span className="error">{error}</span>}
      </div>
      {lastSim && <TestResults sim={lastSim} sessionId={id} />}
    </div>
  );
}
