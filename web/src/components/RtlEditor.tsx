import Editor from '@monaco-editor/react';
import { useEffect, useRef } from 'react';
import '../lib/monaco.ts';

interface Props { value: string; onChange: (v: string) => void; height?: string; onRun?: () => void }

export function RtlEditor({ value, onChange, height = '55vh', onRun }: Props) {
  const onRunRef = useRef(onRun);
  onRunRef.current = onRun;
  const removeRepeatGuard = useRef<(() => void) | null>(null);
  useEffect(() => () => { removeRepeatGuard.current?.(); removeRepeatGuard.current = null; }, []);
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
          // Holding the chord auto-repeats keydown; drop repeats so one press is one run (and no stray newline).
          const node = editor.getContainerDomNode();
          const guard = (e: KeyboardEvent) => {
            if (e.repeat && (e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); }
          };
          removeRepeatGuard.current?.();
          node.addEventListener('keydown', guard, true);
          removeRepeatGuard.current = () => node.removeEventListener('keydown', guard, true);
        }}
        options={{ minimap: { enabled: false }, fontSize: 13, tabSize: 2, insertSpaces: true, scrollBeyondLastLine: false, automaticLayout: true }}
      />
    </div>
  );
}
