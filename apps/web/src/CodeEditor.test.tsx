import { describe, expect, it, vi } from 'vitest';
import { isValidElement } from 'react';

import { CodeEditor } from './CodeEditor';

vi.mock('@monaco-editor/react', () => ({
  default: 'MockEditor'
}));

describe('CodeEditor', () => {
  it('starts empty with a neutral language and forwards edits', () => {
    const onChange = vi.fn();
    const element = CodeEditor({ value: undefined, onChange });

    expect(isValidElement(element)).toBe(true);
    expect(element.props.value).toBe('');
    expect(element.props.language).toBe('plaintext');
    element.props.onChange(undefined);
    element.props.onChange('const answer = 42;');
    expect(onChange).toHaveBeenNthCalledWith(1, '');
    expect(onChange).toHaveBeenNthCalledWith(2, 'const answer = 42;');
  });

  it('preserves the optional language and read-only mode', () => {
    const element = CodeEditor({ value: 'text', language: 'plaintext', readOnly: true, onChange: vi.fn() });

    expect(element.props.value).toBe('text');
    expect(element.props.language).toBe('plaintext');
    expect(element.props.options.readOnly).toBe(true);
  });
});