import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
const colors = new Map<string, { background: string; color: string }>();
for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)) {
  const declarations = new Map<string, string>();
  for (const declaration of body.split(';')) {
    const colon = declaration.indexOf(':');
    if (colon !== -1) declarations.set(declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim());
  }
  const background = declarations.get('background-color');
  const color = declarations.get('color');
  if (!background || !color) continue;
  for (const selector of selectors.split(',')) {
    const name = selector.trim();
    if (/^\.plaque-[\w-]+$/u.test(name)) colors.set(name, { background, color });
  }
}
function luminance(hex: string): number {
  assert.match(hex, /^#[\da-f]{6}$/iu, `Expected a six-digit color, received ${hex}`);
  const channels = [1, 3, 5].map((offset) => {
    const component = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return component <= 0.04045 ? component / 12.92 : ((component + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}
function contrast(foreground: string, background: string): number {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test('기본 plaque 색상 대비 측정 (다른 색상은 보고만)', () => {
  assert.ok(colors.size >= 2, 'plaque 색상 정의를 찾지 못했습니다');
  for (const [name, pair] of colors) console.log(`${name}: ${pair.color} / ${pair.background} = ${contrast(pair.color, pair.background).toFixed(4)}:1`);
});
for (const name of ['.plaque-green', '.plaque-forest']) {
  test(`${name} 텍스트 대비는 4.5:1 이상`, () => {
    const pair = colors.get(name);
    assert.ok(pair, `${name}의 배경과 글자 색이 필요합니다`);
    const ratio = contrast(pair.color, pair.background);
    assert.ok(ratio >= 4.5, `${name} 대비 ${ratio.toFixed(4)}:1 < 4.5:1`);
  });
}
