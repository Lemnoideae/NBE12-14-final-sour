import assert from 'node:assert/strict';
import { after, afterEach, test } from 'node:test';
import { registerHooks } from 'node:module';
import React from 'react';
import { JSDOM } from 'jsdom';

// 화면이 import하는 이미지 파일을 가짜 모듈로 바꾼다 (apiPurchaseHistory.test.ts와 같음)
const assets = registerHooks({ load(url, context, nextLoad) {
  if (/\.(jpg|png|webp|svg)(\?.*)?$/.test(url)) return { format: 'module', source: 'export default "/asset";', shortCircuit: true };
  return nextLoad(url, context);
} });
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost', pretendToBeVisual: true });
for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true,
})) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
const { render, screen, fireEvent, cleanup } = await import('@testing-library/react');
const { ApiProvider } = await import('../src/api/ApiProvider');
const { createApiClient } = await import('../src/api/client');
const { createQueryClient } = await import('../src/api/queryClient');
const { CreditChargeScreenPhone } = await import('../src/components/CreditChargeScreenPhone');
const clients: Array<ReturnType<typeof createQueryClient>> = [];
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) {
    // MutationCache.clear()는 주문 생성 요청 기록을 지우면서 5분짜리 정리 타이머를 남겨 node가 끝나지 않는다.
    // destroy()로 타이머까지 끈다 (apiSignup.test.ts와 같은 방식)
    for (const mutation of client.getMutationCache().getAll()) mutation.destroy();
    client.clear();
  }
});
after(() => { assets.deregister(); dom.window.close(); });

const ORDER_ID = 'b6f1e2d3-8a7c-4b5e-9f0a-1c2d3e4f5a6b';
const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ code: 'SUCCESS', message: '성공', data }), { status });
interface Call { path: string; method?: string; body?: BodyInit | null }

// 로그인한 회원으로 충전 화면만 띄운다. 서버 응답은 respond가 정하고, 나간 요청은 calls에 쌓인다
function mount(respond: (path: string) => Response) {
  const calls: Call[] = [];
  const client = createApiClient({ fetch: (async (input, init) => {
    const path = String(input);
    calls.push({ path, method: init?.method, body: init?.body });
    return respond(path);
  }) as typeof fetch });
  client.session.signIn('member');
  const queryClient = createQueryClient(); clients.push(queryClient);
  render(React.createElement(ApiProvider, { client, queryClient,
    children: React.createElement(CreditChargeScreenPhone, { onBack: () => {} }) }));
  return calls;
}

test('충전 금액을 고르면 그 금액으로 주문을 만들고 서버가 준 주문 이름과 금액을 보여 준다', async () => {
  // given: 서버는 5,000원 주문을 만들어 201로 응답한다
  const calls = mount(() => ok({ orderId: ORDER_ID, orderName: '크레딧 5,000', amount: 5000 }, 201));

  // when
  fireEvent.click(screen.getByRole('button', { name: '5,000원' }));

  // then
  await screen.findByText('크레딧 5,000 · 5,000원');
  assert.deepEqual(calls, [{ path: '/api/v1/payments', method: 'POST', body: JSON.stringify({ amount: 5000 }) }]);
});

test('주문을 만들지 못하면 서버 오류 메시지를 보여 주고 금액을 다시 고를 수 있다', async () => {
  // given: 서버가 500 COMMON_INTERNAL_ERROR로 응답한다 (ErrorCode.java의 문구 그대로)
  mount(() => new Response(JSON.stringify({ code: 'COMMON_INTERNAL_ERROR', message: '서버 오류가 발생했습니다.', data: null }), { status: 500 }));

  // when
  fireEvent.click(screen.getByRole('button', { name: '5,000원' }));

  // then
  const alert = await screen.findByRole('alert');
  assert.equal(alert.textContent, '주문을 만들지 못했습니다. 서버 오류가 발생했습니다.');
  assert.equal((screen.getByRole('button', { name: '5,000원' }) as HTMLButtonElement).disabled, false);
});
