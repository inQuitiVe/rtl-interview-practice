import { readFileSync } from 'node:fs';

const css = readFileSync('web/src/styles.css', 'utf8');

it('only the START bubble and a hot cell move in a loop', () => {
  const loops = [...css.matchAll(/animation:\s*([\w-]+)[^;]*infinite/g)].map((m) => m[1]);
  expect(loops.sort()).toEqual(['hop', 'pulse']);
});

it('the button style stays out of the whiteboard editor', () => {
  const rules = [...css.matchAll(/^(button[^{]*)\{/gm)].map((m) => m[1]).filter((s) => /^button(,|:active|:disabled|:where| )/.test(s));
  expect(rules.length).toBeGreaterThanOrEqual(3);
  for (const rule of rules) expect(rule).toContain('button:where(:not(.excalidraw *))');
});
