import { useRef, useState } from 'react';
import type { SessionView, SimResult } from '../../../shared/types.ts';
import { api, ApiError } from '../api.ts';
import { loadDraft, saveDraft } from '../lib/drafts.ts';
import { runShortcutKeys, runShortcutLabel } from '../lib/platform.ts';
import { RtlEditor } from './RtlEditor.tsx';
import { TestResults } from './TestResults.tsx';

interface Props { view: SessionView; onView: (v: SessionView) => void; lastSim: SimResult | null; onSim: (s: SimResult) => void }

const skeleton = (top: string) => `module ${top} (\n  // copy the interface from the problem statement\n);\n\nendmodule\n`;

export function RtlPhase({ view, onView, lastSim, onSim }: Props) {
  const id = view.state.id;
  const top = view.problem.meta.topModule;
  const [code, setCode] = useState(() => loadDraft(id, 'rtl') ?? skeleton(top));
  const [running, setRunning] = useState(false);
  const busy = useRef(false);
  const [error, setError] = useState<string | null>(null);

  // Every in-flight request (run, give up) holds `busy`, so the keyboard shortcut cannot start a second one.
  async function run(action: () => Promise<void>) {
    busy.current = true;
    setRunning(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && e.status === 409) api.getSession(id).then(onView, () => {});
    } finally {
      busy.current = false;
      setRunning(false);
    }
  }

  // Shared by the button and Cmd/Ctrl+Enter; the ref stops a second press in the same tick.
  const submit = async () => {
    if (busy.current || !code.trim()) return;
    await run(async () => {
      const r = await api.submitRtl(id, code);
      onSim(r.sim);
      onView(r.view);
    });
  };
  const giveUp = () => {
    if (!window.confirm('Give up on the RTL? It is recorded as not passed, the code review is skipped, and the session moves on.')) return;
    return run(async () => onView(await api.giveUp(id, 'rtl')));
  };

  const resetToStarter = () => {
    if (!window.confirm('Replace your code with the starter? The code in the editor now will be lost.')) return;
    const starter = skeleton(top);
    setCode(starter);
    saveDraft(id, 'rtl', starter);
  };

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
        onRun={submit}
      />
      <div className="actions">
        <button onClick={submit} disabled={running || !code.trim()} aria-keyshortcuts={runShortcutKeys()}>
          {running ? 'Running…' : <>Run testbench <kbd aria-hidden="true">{runShortcutLabel()}</kbd></>}
        </button>
        <button className="secondary" onClick={resetToStarter} disabled={running}>Reset to starter</button>
        <button className="secondary" onClick={giveUp} disabled={running}>Give up</button>
        <span className="muted">Runs so far: {view.state.rtl.attempts}</span>
        {error && <span className="error">{error}</span>}
      </div>
      {lastSim && <TestResults sim={lastSim} sessionId={id} />}
    </div>
  );
}
