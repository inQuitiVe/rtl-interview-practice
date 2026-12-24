import { useEffect } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SessionView } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { WhiteboardPhase } from '../../web/src/components/WhiteboardPhase.tsx';

// The canvas is replaced by a board that holds one element. It behaves like Excalidraw where the drafts depend on it: a class
// component that reports every update and empties its scene in componentWillUnmount.
const board = vi.hoisted(() => ({ element: { id: 'box' }, initialScene: undefined as unknown }));
vi.mock('../../web/src/components/Whiteboard.tsx', async () => {
  const { Component } = await import('react');
  class Whiteboard extends Component<{ initialScene: unknown; onReady: (a: unknown) => void; onChange: () => void }> {
    elements: unknown[] = [board.element];
    componentDidMount() {
      board.initialScene = this.props.initialScene;
      this.props.onReady({ getSceneElements: () => this.elements });
    }
    componentDidUpdate() {
      this.props.onChange();
    }
    componentWillUnmount() {
      this.elements = [];
    }
    render() {
      return null;
    }
  }
  return {
    Whiteboard,
    exportPngBase64: async () => 'PNG',
    sceneJson: (a: { getSceneElements: () => unknown[] }) => JSON.stringify({ elements: a.getSceneElements() }),
    toSceneData: (v: unknown) => {
      const scene = typeof v === 'string' ? JSON.parse(v) : v;
      return Array.isArray(scene?.elements) ? scene : null;
    },
  };
});

const view = (selfGraded: boolean) =>
  ({
    state: { id: 'S1', phase: 'whiteboard', whiteboard: { round: 0, visibleHints: [], revealedPoints: [] } },
    selfGraded,
  }) as unknown as SessionView;

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(api, 'latestWhiteboard').mockResolvedValue({ scene: null, ports: '', tradeoffs: '' });
});
afterEach(() => vi.restoreAllMocks());

async function submitAs(selfGraded: boolean, button: string) {
  const after = view(selfGraded);
  const submit = vi.spyOn(api, 'submitWhiteboard').mockResolvedValue(after);
  const onView = vi.fn();
  const setWaiting = vi.fn();
  render(<WhiteboardPhase view={view(selfGraded)} onView={onView} setWaiting={setWaiting} />);
  await userEvent.type(await screen.findByRole('textbox', { name: 'Ports' }), 'clk in 1');
  await userEvent.type(screen.getByRole('textbox', { name: 'Tradeoffs' }), 'none');
  await userEvent.click(screen.getByRole('button', { name: button }));
  expect(submit).toHaveBeenCalledExactlyOnceWith('S1', { pngBase64: 'PNG', scene: { elements: [board.element] }, ports: 'clk in 1', tradeoffs: 'none' });
  expect(onView).toHaveBeenCalledWith(after);
  return setWaiting;
}

it('Check my plan submits without waiting for anything', async () => {
  expect(await submitAs(true, 'Check my plan')).not.toHaveBeenCalledWith(true);
});

it('Submit for review waits for the AI', async () => {
  expect(await submitAs(false, 'Submit for review')).toHaveBeenCalledWith(true);
});

it('keeps the drawing when the board unmounts with a save still due', async () => {
  const { unmount } = render(<WhiteboardPhase view={view(true)} onView={vi.fn()} setWaiting={vi.fn()} />);
  // The typing updates the board, which starts the 500 ms save timer.
  await userEvent.type(await screen.findByRole('textbox', { name: 'Ports' }), 'c');
  unmount();
  expect(JSON.parse(localStorage.getItem('rtl-practice:draft:S1:scene')!)).toEqual({ elements: [board.element] });
});

it('takes the last submitted drawing over a scene draft without elements', async () => {
  const submitted = { elements: [{ id: 'submitted' }] };
  localStorage.setItem('rtl-practice:draft:S1:scene', '{"elements":[]}');
  localStorage.setItem('rtl-practice:draft:S1:ports', 'clk');
  localStorage.setItem('rtl-practice:draft:S1:tradeoffs', 'none');
  vi.mocked(api.latestWhiteboard).mockResolvedValue({ scene: submitted, ports: 'old', tradeoffs: 'old' });
  render(<WhiteboardPhase view={view(true)} onView={vi.fn()} setWaiting={vi.fn()} />);
  expect(await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Ports' })).toHaveProperty('value', 'clk');
  expect(board.initialScene).toEqual(submitted);
});
