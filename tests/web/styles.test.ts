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

it('white text on a phase colour has a contrast of at least 4.5:1', () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const name of ['arch', 'rtl', 'signoff', 'eco']) {
    const hex = new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(css)![1];
    expect(1.05 / (luminance(hex) + 0.05), `${name} ${hex}`).toBeGreaterThanOrEqual(4.5);
  }
});

it('only what can be pressed has a hard bottom edge', () => {
  const edged = [...css.matchAll(/^\s*([^{}\n]+?) \{[^{}]*box-shadow: 0 [1-9]px 0 /gm)].map((m) => m[1]);
  expect(edged.length).toBeGreaterThanOrEqual(3);
  for (const selector of edged) expect(selector).toMatch(/button|\.leave/);
});
