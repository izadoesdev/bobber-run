// WCAG 2.2 relative luminance.
import { expect, test } from 'bun:test';
const css = await Bun.file(new URL('../styles/ui.css', import.meta.url)).text();
const token = (name: string): string => {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(css);
  if (!match) throw new Error(`Missing color token: ${name}`);
  return match[1];
};
function luminance(hex: string): number {
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
function contrast(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}
for (const name of ['ink', 'muted', 'good', 'warn', 'bad', 'sea']) {
  test(`${name} is readable on both sticker surfaces`, () => {
    for (const bg of ['milk', 'well']) expect(contrast(token(name), token(bg))).toBeGreaterThanOrEqual(4.5);
  });
}
for (const name of ['milk', 'lime', 'golden', 'mint', 'coral', 'sky', 'wind', 'divider']) {
  test(`ink reads on ${name} and the reverse`, () => {
    expect(contrast(token('ink'), token(name))).toBeGreaterThanOrEqual(4.5);
  });
}
test('selected rows, disabled controls and buttons retain readable text', () => {
  expect(css).toMatch(/\.item\.sel\s*\{[^}]*background: var\(--ink\); color: var\(--milk\)/);
  expect(css).toMatch(/\.btn:disabled\s*\{[^}]*background: var\(--divider\); color: var\(--muted\)/);
  expect(contrast(token('muted'), token('divider'))).toBeGreaterThanOrEqual(4.5);
  for (const fill of ['lime', 'coral', 'wind']) {
    expect(css).toContain(`background: var(--${fill}); color: var(--ink)`);
  }
});
