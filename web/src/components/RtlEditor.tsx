import Editor from '@monaco-editor/react';
import '../lib/monaco.ts';

export function RtlEditor({ value, onChange, height = '55vh' }: { value: string; onChange: (v: string) => void; height?: string }) {
  return (
    <div className="editor">
      <Editor
        height={height}
        language="systemverilog"
        value={value}
        onChange={(v) => onChange(v ?? '')}
        options={{ minimap: { enabled: false }, fontSize: 13, tabSize: 2, insertSpaces: true, scrollBeyondLastLine: false, automaticLayout: true }}
      />
    </div>
  );
}
