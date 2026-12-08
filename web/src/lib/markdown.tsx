import type { ReactNode } from 'react';

/*
 * A deliberately small Markdown renderer for problem statements and follow-up prompts.
 * Supported: ATX headings, paragraphs, fenced code blocks, "-"/"*"/"1." lists nested by
 * indentation, `inline code` and **bold**. Everything is rendered as React text nodes, so raw
 * HTML in the source shows up as text. Problem files must stick to this subset.
 */

type Block =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'list'; ordered: boolean; items: ListItem[] }
  | { kind: 'para'; text: string };
interface ListItem { text: string; children: Block[] }

const FENCE = /^\s*```/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const LIST_ITEM = /^(\s*)([-*]|\d+\.)\s+(.*)$/;

const isBlockStart = (line: string) => FENCE.test(line) || HEADING.test(line) || LIST_ITEM.test(line);

function parseList(lines: string[], start: number): [Block, number] {
  const first = LIST_ITEM.exec(lines[start])!;
  const indent = first[1].length;
  const ordered = /\d/.test(first[2]);
  // Same indent and same marker kind ("-"/"*" versus "1.") continues this list.
  const sameList = (m: RegExpExecArray) => m[1].length === indent && /\d/.test(m[2]) === ordered;
  const items: ListItem[] = [];
  let i = start;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      // A blank line ends the list unless the next item continues it.
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      const next = j < lines.length ? LIST_ITEM.exec(lines[j]) : null;
      if (next && (sameList(next) || next[1].length > indent)) {
        i = j;
        continue;
      }
      break;
    }
    const m = LIST_ITEM.exec(line);
    const last = items[items.length - 1];
    if (m && sameList(m)) {
      items.push({ text: m[3].trim(), children: [] });
      i++;
    } else if (m && m[1].length > indent && last) {
      const [sub, next] = parseList(lines, i);
      last.children.push(sub);
      i = next;
    } else if (!m && last && line.length - line.trimStart().length > indent && !isBlockStart(line)) {
      last.text += ' ' + line.trim();
      i++;
    } else {
      break;
    }
  }
  return [{ kind: 'list', ordered, items }, i];
}

function parseBlocks(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
    } else if (FENCE.test(line)) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !FENCE.test(lines[i])) body.push(lines[i++]);
      i++; // the closing fence, if any
      blocks.push({ kind: 'code', text: body.join('\n') });
    } else if (HEADING.test(line)) {
      const h = HEADING.exec(line)!;
      blocks.push({ kind: 'heading', level: h[1].length, text: h[2].trim() });
      i++;
    } else if (LIST_ITEM.test(line)) {
      const [list, next] = parseList(lines, i);
      blocks.push(list);
      i = next;
    } else {
      const para: string[] = [];
      while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) para.push(lines[i++].trim());
      blocks.push({ kind: 'para', text: para.join(' ') });
    }
  }
  return blocks;
}

function renderInline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const token = /`([^`]+)`|\*\*([^*]+)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = token.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(m[1] !== undefined ? <code key={m.index}>{m[1]}</code> : <strong key={m.index}>{m[2]}</strong>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function renderBlocks(blocks: Block[]): ReactNode[] {
  return blocks.map((b, k) => {
    switch (b.kind) {
      case 'heading': {
        // "#" maps to <h2>: the page already owns <h1>.
        const Tag = `h${Math.min(b.level + 1, 6)}` as 'h2';
        return <Tag key={k}>{renderInline(b.text)}</Tag>;
      }
      case 'code':
        return (
          <pre key={k}>
            <code>{b.text}</code>
          </pre>
        );
      case 'list': {
        const Tag = b.ordered ? 'ol' : 'ul';
        return (
          <Tag key={k}>
            {b.items.map((item, j) => (
              <li key={j}>
                {renderInline(item.text)}
                {renderBlocks(item.children)}
              </li>
            ))}
          </Tag>
        );
      }
      case 'para':
        return <p key={k}>{renderInline(b.text)}</p>;
    }
  });
}

export function Markdown({ text }: { text: string }) {
  return <div className="md">{renderBlocks(parseBlocks(text.replace(/\r\n/g, '\n').split('\n')))}</div>;
}
