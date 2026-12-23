import { render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { RtlEditor } from '../../web/src/components/RtlEditor.tsx';

const fakeMonaco = { KeyMod: { CtrlCmd: 2048 }, KeyCode: { Enter: 3 } };
let editorProps: Record<string, unknown> = {};
const container = document.createElement('div');
const fakeEditor = { addCommand: vi.fn(), getContainerDomNode: () => container };

vi.mock('../../web/src/lib/monaco.ts', () => ({}));
vi.mock('@monaco-editor/react', () => ({
  default: (props: { onMount?: (e: unknown, m: unknown) => void }) => {
    editorProps = props as Record<string, unknown>;
    useEffect(() => {
      props.onMount?.(fakeEditor, fakeMonaco);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return null;
  },
}));

beforeEach(() => fakeEditor.addCommand.mockClear());

describe('RtlEditor', () => {
  it('is dark, names its file, and can be read-only', () => {
    const { rerender } = render(<RtlEditor value="x" onChange={() => {}} fileName="fifo.sv" readOnly />);
    expect(screen.getByText('fifo.sv')).toBeTruthy();
    expect(editorProps.theme).toBe('vs-dark');
    expect(editorProps.options).toMatchObject({ readOnly: true });
    rerender(<RtlEditor value="x" onChange={() => {}} />);
    expect(screen.queryByText('fifo.sv')).toBeNull();
    expect(editorProps.options).toMatchObject({ readOnly: false });
  });

  it('the code editor binds Cmd/Ctrl+Enter and runs the latest handler', () => {
    const first = vi.fn(), second = vi.fn();
    const { rerender } = render(<RtlEditor value="" onChange={() => {}} onRun={first} />);
    rerender(<RtlEditor value="" onChange={() => {}} onRun={second} />);
    expect(fakeEditor.addCommand).toHaveBeenCalledWith(2048 | 3, expect.any(Function));
    fakeEditor.addCommand.mock.calls[0][1]();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  describe('held Cmd/Ctrl+Enter', () => {
    const press = (target: HTMLElement, init: KeyboardEventInit) => {
      const seen = vi.fn();
      target.addEventListener('keydown', seen);
      const ev = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter', ...init });
      target.dispatchEvent(ev);
      target.removeEventListener('keydown', seen);
      return { ev, seen };
    };

    it.each([['metaKey'], ['ctrlKey']])('drops auto-repeat keydowns for %s+Enter before they reach the editor', (mod) => {
      render(<RtlEditor value="" onChange={() => {}} />);
      const child = document.createElement('textarea');
      container.appendChild(child);
      const repeated = press(child, { [mod]: true, repeat: true });
      expect(repeated.ev.defaultPrevented).toBe(true);
      expect(repeated.seen).not.toHaveBeenCalled();
      const first = press(child, { [mod]: true, repeat: false });
      expect(first.ev.defaultPrevented).toBe(false);
      expect(first.seen).toHaveBeenCalledTimes(1);
      child.remove();
    });

    it('lets plain repeated Enter (new lines while typing) through', () => {
      render(<RtlEditor value="" onChange={() => {}} />);
      const child = document.createElement('textarea');
      container.appendChild(child);
      const r = press(child, { repeat: true });
      expect(r.ev.defaultPrevented).toBe(false);
      expect(r.seen).toHaveBeenCalledTimes(1);
      child.remove();
    });

    it('stops filtering once the editor unmounts', () => {
      const { unmount } = render(<RtlEditor value="" onChange={() => {}} />);
      unmount();
      expect(press(container, { metaKey: true, repeat: true }).ev.defaultPrevented).toBe(false);
    });
  });
});
