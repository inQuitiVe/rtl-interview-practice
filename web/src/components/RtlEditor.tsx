import Editor from '@monaco-editor/react';
import { useRef } from 'react';
import '../lib/monaco.ts';

interface Props { value: string; onChange: (v: string) => void; height?: string; onRun?: () => void }

export function RtlEditor({ value, onChange, height = '55vh', onRun }: Props) {
  const onRunRef = useRef(onRun);
  onRunRef.current = onRun;
  return (
    <div className="editor">
      <Editor
        height={height}
        language="systemverilog"
        value={value}
        onChange={(v) => onChange(v ?? '')}
        onMount={(editor, monaco) => {
          // CtrlCmd is Cmd on macOS and Ctrl elsewhere.
          editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => onRunRef.current?.());
        }}
        options={{ minimap: { enabled: false }, fontSize: 13, tabSize: 2, insertSpaces: true, scrollBeyondLastLine: false, automaticLayout: true }}
      />
    </div>
  );
}
