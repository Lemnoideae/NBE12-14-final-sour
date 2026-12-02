import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { after, afterEach, test } from 'node:test';
import React from 'react';
import { JSDOM } from 'jsdom';
import { installDialogStub } from './helpers/dialogStub';
import { stubMatchMedia } from './helpers/matchMedia';

// 결제 인증을 마치고 토스가 돌려보낸 주소로 앱 전체를 띄운다 (준비 코드는 apiShopModal.test.ts와 같음)
const assets = registerHooks({ load(url, context, nextLoad) {
  if (/\/api\/mode\.ts$/.test(url)) return { format: 'module', source: 'export const API_MODE = "api"; export function selectByMode(impl) { return impl.api; }', shortCircuit: true };
  if (/\.(jpg|png|webp|svg)(\?.*)?$/.test(url)) return { format: 'module', source: 'export default "/asset";', shortCircuit: true };
  return nextLoad(url, context);
} });
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), sessionStorage: dom.window.sessionStorage, IS_REACT_ACT_ENVIRONMENT: true }))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
installDialogStub(dom.window);
dom.window.HTMLElement.prototype.scrollIntoView = function () {};
const { render, cleanup, waitFor, screen } = await import('@testing-library/react');
const { default: App } = await import('../src/App');
const { ApiProvider } = await import('../src/api/ApiProvider');
const { createApiClient } = await import('../src/api/client');
const { createQueryClient } = await import('../src/api/queryClient');
const { userKeys } = await import('../src/api/users');
const { soundManager } = await import('../src/utils/sound');
soundManager.enabled = false;

const ORDER_ID = 'b6f1e2d3-8a7c-4b5e-9f0a-1c2d3e4f5a6b';
const PAYMENT_KEY = 'tgen_20261202210000AbCd1';
const profile = { id: 30, nickname: '학생', email: 'test@example.test', role: 'USER', status: 'ACTIVE', profileImageUrl: null,
  university: { id: 8, name: '한양대학교', logoUrl: null }, department: { id: 1, name: '공학과' },
  clicker: { level: 1, clickPower: 1, nextLevelRequiredScore: 10 }, totalContribScore: 1000, totalAttackScore: 0, creditBalance: 0 };
const confirmed = { orderId: ORDER_ID, status: 'DONE', method: '카드', approvedAt: '2026-12-02T22:00:00+09:00', chargedCredit: 5000, creditBalance: 5000 };
interface Call { path: string; method?: string; body?: BodyInit | null }

const clients: Array<ReturnType<typeof createQueryClient>> = [];
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) {
    for (const mutation of client.getMutationCache().getAll()) mutation.destroy();
    client.clear();
  }
  dom.window.history.replaceState(null, '', '/');
  dom.window.sessionStorage.clear();
});
after(() => { assets.deregister(); dom.window.close(); });

// 로그인한 회원으로 앱 전체를 띄운다. 나간 요청은 calls에 쌓인다 (경로는 /api/v1 뒤만)
function mount() {
  stubMatchMedia(dom.window as unknown as Window, []);
  const calls: Call[] = [];
  const client = createApiClient({ fetch: (async (input, init) => {
    const path = new URL(String(input), 'http://localhost').pathname.replace(/^\/api\/v1/u, '');
    calls.push({ path, method: init?.method, body: init?.body });
    const responses: Record<string, unknown> = { '/users/me': profile, '/payments/confirm': confirmed,
      '/map/universities': [], '/clickers': [], '/items/me/active': null, '/items': [], '/alliances/me': null,
      '/rankings/universities': { items: [], myUniversity: null, hasNext: false, page: 0, size: 20, totalCount: 0 } };
    return path in responses ? Response.json({ code: 'SUCCESS', message: '', data: responses[path] })
      : Response.json({ code: 'NOT_FOUND', message: 'No fixture' }, { status: 404 });
  }) as typeof fetch });
  const queryClient = createQueryClient(); clients.push(queryClient);
  client.session.signIn('test'); queryClient.setQueryData(userKeys.me, profile);
  render(React.createElement(ApiProvider, { client, queryClient, children: React.createElement(App) }));
  return calls;
}

test('결제 인증 성공 주소로 돌아오면 그 값으로 결제 승인을 한 번 요청하고 주소의 쿼리를 지운다', async () => {
  // given: 토스가 successUrl(/?payment=success) 뒤에 paymentKey·orderId·amount·paymentType을 붙여 돌려보낸 주소
  dom.window.history.replaceState(null, '', `/?payment=success&paymentKey=${PAYMENT_KEY}&orderId=${ORDER_ID}&amount=5000&paymentType=NORMAL`);

  // when
  const calls = mount();

  // then: 새로고침해도 결제 승인을 다시 보내지 않도록 쿼리를 지운다
  await waitFor(() => assert.ok(calls.some((call) => call.path === '/payments/confirm')));
  assert.deepEqual(calls.filter((call) => call.path === '/payments/confirm'), [{ path: '/payments/confirm', method: 'POST',
    body: JSON.stringify({ paymentKey: PAYMENT_KEY, orderId: ORDER_ID, amount: 5000 }) }]);
  assert.equal(dom.window.location.search, '');
});

test('결제 승인이 끝나면 충전한 크레딧과 보유 크레딧을 보여 주고 내 정보를 다시 불러온다', async () => {
  // given: 결제 인증 성공 주소. 서버는 결제 승인 200(DONE, 5,000 충전, 보유 5,000)으로 응답한다
  dom.window.history.replaceState(null, '', `/?payment=success&paymentKey=${PAYMENT_KEY}&orderId=${ORDER_ID}&amount=5000&paymentType=NORMAL`);

  // when
  const calls = mount();

  // then: 상점 헤더의 보유 크레딧이 내 정보(/users/me)를 쓰므로, 결제 승인 뒤에 다시 불러와야 한다
  assert.ok(await screen.findByText('5,000 크레딧을 충전했습니다.'));
  assert.ok(screen.getByText('보유 크레딧 5,000'));
  await waitFor(() => {
    const confirmAt = calls.findIndex((call) => call.path === '/payments/confirm');
    assert.ok(calls.slice(confirmAt + 1).some((call) => call.path === '/users/me'));
  });
});
