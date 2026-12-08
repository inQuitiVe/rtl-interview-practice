import { render, screen } from '@testing-library/react';
import { Markdown } from '../../web/src/lib/markdown.tsx';

describe('Markdown', () => {
  it('renders headings, paragraphs with inline code and bold, and fenced code verbatim', () => {
    const src = ['# Title', '', 'Intro with `wr_en` and **bold**,', 'wrapped onto a second line.', '', '```systemverilog', 'module m;', '  logic a;', 'endmodule', '```', '', '## Behavior'].join('\n');
    const { container } = render(<Markdown text={src} />);
    expect(screen.getByRole('heading', { name: 'Title' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Behavior' })).toBeTruthy();
    const p = container.querySelector('p')!;
    expect(p.textContent).toBe('Intro with wr_en and bold, wrapped onto a second line.');
    expect(p.querySelector('code')!.textContent).toBe('wr_en');
    expect(p.querySelector('strong')!.textContent).toBe('bold');
    expect(container.querySelector('pre code')!.textContent).toBe('module m;\n  logic a;\nendmodule');
  });

  it('nests indented list items and joins continuation lines', () => {
    const src = ['- outer one', '  - inner a', '  - inner b', '- outer two', '  continued here', '', '1. first', '2. second'].join('\n');
    const { container } = render(<Markdown text={src} />);
    const top = container.querySelector('ul')!;
    expect(top.children).toHaveLength(2);
    expect(top.children[0].querySelectorAll('ul > li')).toHaveLength(2);
    expect(top.children[1].textContent).toBe('outer two continued here');
    expect(container.querySelectorAll('ol > li')).toHaveLength(2);
  });

  it('shows raw HTML as text instead of rendering it', () => {
    const { container } = render(<Markdown text={'<img src=x onerror="alert(1)"> hi'} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<img src=x');
  });
});
