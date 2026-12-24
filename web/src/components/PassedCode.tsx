import type { SessionView } from '../../../shared/types.ts';
import { useRecord } from '../lib/useRecord.ts';
import { RtlEditor } from './RtlEditor.tsx';

/** The RTL that passed, read-only: the last testbench run of the record. */
export function PassedCode({ view }: { view: SessionView }) {
  const { record, error: loadError } = useRecord(view.state.id);
  const code = record?.rtl.at(-1)?.code;
  const missing = loadError ?? (record && code === undefined ? 'the file is missing' : null);
  return missing !== null ? (
    <p className="error">{`Your code could not be loaded: ${missing}`}</p>
  ) : (
    <RtlEditor value={code ?? ''} onChange={() => {}} readOnly height="100%" fileName={`${view.problem.meta.topModule}.sv`} />
  );
}
