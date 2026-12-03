import assert from 'node:assert/strict';
import { after, afterEach, test } from 'node:test';
import { registerHooks } from 'node:module';
import React from 'react';
import { JSDOM } from 'jsdom';

// 크레딧 내역 화면만 띄운다. 화면이 import하는 이미지 파일은 가짜 모듈로 바꾼다 (apiCreditCharge.test.ts와 같음)
const assets = registerHooks({ load(url, context, nextLoad) {
  if (/\.(jpg|png|webp|svg)(\?.*)?$/.test(url)) return { format: 'module', source: 'export default "/asset";', shortCircuit: true };
  return nextLoad(url, context);
} });
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost', pretendToBeVisual: true });
for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true,
})) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
const { render, screen, cleanup } = await import('@testing-library/react');
const { ApiProvider } = await import('../src/api/ApiProvider');
const { createApiClient } = await import('../src/api/client');
const { createQueryClient } = await import('../src/api/queryClient');
const { CreditHistoryScreenPhone } = await import('../src/components/CreditHistoryScreenPhone');
const clients: Array<ReturnType<typeof createQueryClient>> = [];
afterEach(() => { cleanup(); for (const client of clients.splice(0)) client.clear(); });
after(() => { assets.deregister(); dom.window.close(); });

const ok = (data: unknown) => new Response(JSON.stringify({ code: 'SUCCESS', message: '성공', data }), { status: 200 });

// 로그인한 회원으로 크레딧 내역 화면을 띄운다. /credits/me/history는 history를 돌려준다
function mount(history: unknown) {
  const client = createApiClient({ fetch: (async () => ok(history)) as typeof fetch });
  client.session.signIn('member');
  const queryClient = createQueryClient(); clients.push(queryClient);
  render(React.createElement(ApiProvider, { client, queryClient, children: React.createElement(CreditHistoryScreenPhone, { onBack: () => {} }) }));
}

test('크레딧을 한 번도 충전하지 않았으면 빈 목록 대신 아직 내역이 없다고 알린다', async () => {
  // given: 가입하고 충전한 적 없는 회원. 잔액 0, 내역 0건
  const history = { items: [], page: 0, size: 20, totalCount: 0, hasNext: false, creditBalance: 0 };

  // when
  mount(history);

  // then
  assert.ok(await screen.findByText('아직 크레딧 내역이 없습니다.'));
  assert.ok(screen.getByText('보유 크레딧 0'));
});

test('크레딧 내역 아래에 충전한 크레딧이 안 보이면 내 정보의 결제 내역에서 결제 상태를 확인하라고 안내한다', async () => {
  // given: 2,500을 한 번 충전한 회원. 확인 중(IN_PROGRESS)인 결제는 아직 충전 전이라 크레딧 내역에 나오지 않는다
  const history = { items: [{ creditHistoryId: 1, type: 'CHARGE', amount: 2500, balanceAfter: 2500, item: null,
    orderId: 'b6f1e2d3-8a7c-4b5e-9f0a-1c2d3e4f5a6b', createdAt: '2026-12-03T10:00:00+09:00' }],
    page: 0, size: 20, totalCount: 1, hasNext: false, creditBalance: 2500 };

  // when
  mount(history);

  // then
  assert.ok(await screen.findByText('충전한 크레딧이 안 보이면 내 정보 → 결제 내역에서 결제 상태를 확인하세요.'));
});
