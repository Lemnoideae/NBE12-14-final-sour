import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { registerHooks } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CampusLibraryContext, LibraryEffectContext } from '../src/components/LibraryBonusContext';
import type { ItemShopView } from '../src/hooks/useItemShop';

const assets = registerHooks({ load(url, context, nextLoad) {
  if (/\.(jpg|png|webp|svg)(\?.*)?$/.test(url)) return { format: 'module', source: `export default ${JSON.stringify(new URL(url).pathname)};`, shortCircuit: true };
  return nextLoad(url, context);
} });
const { CampusStage } = await import('../src/components/CampusStage');
const { ActiveItemEffect } = await import('../src/components/ActiveItemEffect');
after(() => assets.deregister());

const stage = () => React.createElement(CampusStage, { level: 1, bubble: '학교' });
const shop = { registerEffectPanel: () => () => {}, effect: null, items: [], effectChecking: false, effectNotice: null } as unknown as ItemShopView;
const effect = () => React.createElement(ActiveItemEffect, { shop });

test('캠퍼스 칩은 명시적인 내 캠퍼스 문맥에만 표시한다', () => {
  assert.doesNotMatch(renderToStaticMarkup(stage()), /campus-library-bonus/);
  const expected = renderToStaticMarkup(React.createElement(CampusLibraryContext.Provider, { value: { kind: 'expected' } }, stage()));
  assert.match(expected, /도서관 근처\(적용 예정\)/);
  const confirmed = renderToStaticMarkup(React.createElement(CampusLibraryContext.Provider, { value: { kind: 'confirmed', multiplier: 1.2 } }, stage()));
  assert.match(confirmed, /도서관 보너스 적용 중/);
});

test('활성 효과는 예상과 서버 최종 배율을 구분하고 없으면 줄이 없다', () => {
  assert.doesNotMatch(renderToStaticMarkup(effect()), /active-library-bonus/);
  assert.match(renderToStaticMarkup(React.createElement(LibraryEffectContext.Provider, { value: { kind: 'expected' } }, effect())), /보너스 적용 예정/);
  assert.match(renderToStaticMarkup(React.createElement(LibraryEffectContext.Provider, { value: { kind: 'confirmed', multiplier: 1.2 } }, effect())), /최종 배율 ×1.2/);
});
