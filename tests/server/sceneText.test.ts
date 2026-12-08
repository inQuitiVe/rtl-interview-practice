import { extractSceneText } from '../../server/judge/sceneText.ts';

describe('extractSceneText', () => {
  it('extracts labels and arrows', () => {
    const scene = {
      elements: [
        { id: 'a', type: 'rectangle', boundElements: [{ id: 't1', type: 'text' }] },
        { id: 't1', type: 'text', text: 'Write ptr', containerId: 'a' },
        { id: 'b', type: 'rectangle', boundElements: [{ id: 't2', type: 'text' }] },
        { id: 't2', type: 'text', text: 'Mem', containerId: 'b' },
        { id: 'r', type: 'arrow', startBinding: { elementId: 'a' }, endBinding: { elementId: 'b' } },
        { id: 'x', type: 'text', text: 'deleted', isDeleted: true },
      ],
    };
    const out = extractSceneText(scene);
    expect(out).toContain('Write ptr -> Mem');
    expect(out).not.toContain('deleted');
  });

  it('keeps free text, arrow labels, and loose arrow ends', () => {
    const scene = {
      elements: [
        { id: 'a', type: 'ellipse' },
        { id: 'n', type: 'text', text: 'pointers have an extra bit' },
        { id: 'r', type: 'arrow', startBinding: { elementId: 'a' }, endBinding: null, boundElements: [{ id: 'l', type: 'text' }] },
        { id: 'l', type: 'text', text: 'wr_en', containerId: 'r' },
        { id: 'gone', type: 'rectangle', isDeleted: true, boundElements: [{ id: 'gt', type: 'text' }] },
        { id: 'gt', type: 'text', text: 'ghost label', containerId: 'gone' },
      ],
    };
    const out = extractSceneText(scene);
    expect(out).toContain('pointers have an extra bit');
    expect(out).toMatch(/\(unlabeled ellipse\) -> \(nothing\).*wr_en/);
    expect(out).not.toContain('ghost label');
    expect(out).not.toMatch(/^- wr_en$/m); // an arrow label is not free text
  });

  it('returns an empty string for anything that is not a scene', () => {
    expect(extractSceneText(null)).toBe('');
    expect(extractSceneText('nope')).toBe('');
    expect(extractSceneText({ elements: 'x' })).toBe('');
  });
});
