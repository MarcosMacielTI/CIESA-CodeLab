import Editor from '@monaco-editor/react';

export type CodeEditorProps = {
  value?: string | null;
  onChange: (value: string) => void;
  language?: string;
  readOnly?: boolean;
};

export function CodeEditor({ value, onChange, language, readOnly = false }: CodeEditorProps) {
  return <Editor
    height="420px"
    theme="vs-dark"
    language={language ?? 'plaintext'}
    value={value ?? ''}
    onChange={(nextValue) => onChange(nextValue ?? '')}
    options={{
      automaticLayout: true,
      minimap: { enabled: false },
      readOnly,
      scrollBeyondLastLine: false,
      tabSize: 2
    }}
  />;
}