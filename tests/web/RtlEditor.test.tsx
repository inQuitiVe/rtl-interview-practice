import { render } from '@testing-library/react';
import { useEffect } from 'react';
import { RtlEditor } from '../../web/src/components/RtlEditor.tsx';

const fakeMonaco = { KeyMod: { CtrlCmd: 2048 }, KeyCode: { Enter: 3 } };
const fakeEditor = { addCommand: vi.fn() };

vi.mock('../../web/src/lib/monaco.ts', () => ({}));
vi.mock('@monaco-editor/react', () => ({
  default: (props: { onMount?: (e: unknown, m: unknown) => void }) => {
    useEffect(() => {
      props.onMount?.(fakeEditor, fakeMonaco);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return null;
  },
}));

beforeEach(() => fakeEditor.addCommand.mockClear());

describe('RtlEditor', () => {
  it('the code editor binds Cmd/Ctrl+Enter and runs the latest handler', () => {
    const first = vi.fn(), second = vi.fn();
    const { rerender } = render(<RtlEditor value="" onChange={() => {}} onRun={first} />);
    rerender(<RtlEditor value="" onChange={() => {}} onRun={second} />);
    expect(fakeEditor.addCommand).toHaveBeenCalledWith(2048 | 3, expect.any(Function));
    fakeEditor.addCommand.mock.calls[0][1]();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });
});
