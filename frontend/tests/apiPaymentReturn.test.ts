import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { after, afterEach, test } from 'node:test';
import React from 'react';
import { JSDOM } from 'jsdom';
import { installDialogStub } from './helpers/dialogStub';
import { stubMatchMedia } from './helpers/matchMedia';
import { assertAbsent } from './helpers/domAssert';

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
const { render, cleanup, waitFor, screen, fireEvent } = await import('@testing-library/react');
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
// replies로 API별 응답(상태 코드, 응답 코드·메시지, data)을 바꿀 수 있다. 기본 결제 승인 응답은 200 DONE
type Reply = { status?: number; code?: string; message?: string; data: unknown };
function mount(replies: Record<string, Reply> = {}) {
  stubMatchMedia(dom.window as unknown as Window, []);
  const calls: Call[] = [];
  const client = createApiClient({ fetch: (async (input, init) => {
    const path = new URL(String(input), 'http://localhost').pathname.replace(/^\/api\/v1/u, '');
    calls.push({ path, method: init?.method, body: init?.body });
    const responses: Record<string, Reply> = { '/users/me': { data: profile },
      '/payments/confirm': { data: confirmed }, '/map/universities': { data: [] }, '/clickers': { data: [] },
      '/items/me/active': { data: null }, '/items': { data: [] }, '/alliances/me': { data: null },
      '/rankings/universities': { data: { items: [], myUniversity: null, hasNext: false, page: 0, size: 20, totalCount: 0 } },
      ...replies };
    const reply = responses[path];
    return reply ? Response.json({ code: reply.code ?? 'SUCCESS', message: reply.message ?? '', data: reply.data }, { status: reply.status ?? 200 })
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

test('결제 승인이 확인 중(202)이면 다시 확인 버튼을 보여 주고, 다시 확인해 완료됐으면 충전 결과를 보여 주고 내 정보를 다시 불러온다', async () => {
  // given: 결제 승인은 202(확인 중)로 끝나고, 그 사이 서버 스케줄러가 확정해 상태 조회는 DONE이다
  dom.window.history.replaceState(null, '', `/?payment=success&paymentKey=${PAYMENT_KEY}&orderId=${ORDER_ID}&amount=5000&paymentType=NORMAL`);
  const calls = mount({
    '/payments/confirm': { status: 202, data: { orderId: ORDER_ID, status: 'IN_PROGRESS' } },
    [`/payments/${ORDER_ID}`]: { data: { orderId: ORDER_ID, orderName: '크레딧 5,000', amount: 5000, status: 'DONE', method: '카드',
      approvedAt: '2026-12-02T22:03:00+09:00', canceledAt: null, failCode: null, failMessage: null } },
  });
  assert.ok(await screen.findByText('결제를 확인하고 있습니다. 잠시 후 다시 확인해 주세요.'));

  // when
  fireEvent.click(screen.getByRole('button', { name: '결제 결과 다시 확인' }));

  // then
  assert.ok(await screen.findByText('5,000 크레딧을 충전했습니다.'));
  await waitFor(() => {
    const checkedAt = calls.findIndex((call) => call.path === `/payments/${ORDER_ID}`);
    assert.ok(checkedAt >= 0 && calls.slice(checkedAt + 1).some((call) => call.path === '/users/me'));
  });
});

test('다시 확인한 결제가 실패(ABORTED)로 끝났으면 다시 확인 버튼을 없애고 충전되지 않았다고 알린다', async () => {
  // given: 결제 승인은 202(확인 중), 서버 스케줄러가 토스에 조회해 만료로 확정했다 (TossPaymentsClient의 EXPIRED 기록)
  dom.window.history.replaceState(null, '', `/?payment=success&paymentKey=${PAYMENT_KEY}&orderId=${ORDER_ID}&amount=5000&paymentType=NORMAL`);
  mount({
    '/payments/confirm': { status: 202, data: { orderId: ORDER_ID, status: 'IN_PROGRESS' } },
    [`/payments/${ORDER_ID}`]: { data: { orderId: ORDER_ID, orderName: '크레딧 5,000', amount: 5000, status: 'ABORTED', method: null,
      approvedAt: null, canceledAt: null, failCode: 'EXPIRED', failMessage: '토스 결제 만료' } },
  });

  // when
  fireEvent.click(await screen.findByRole('button', { name: '결제 결과 다시 확인' }));

  // then
  const alert = await screen.findByRole('alert');
  assert.equal(alert.textContent, '결제가 완료되지 않아 크레딧이 충전되지 않았습니다. 토스 결제 만료');
  assertAbsent(screen.queryByRole('button', { name: '결제 결과 다시 확인' }));
});

test('다시 확인했는데 아직 확인 중(IN_PROGRESS)이면 확인한 시각과 몇 분 걸릴 수 있다는 안내를 보여 주고 버튼을 남긴다', async () => {
  // given: 결제 승인은 202(확인 중). 서버 스케줄러가 아직 토스에 조회하지 않아(202 뒤 2분 지나야 대상) 상태 조회도 IN_PROGRESS다
  dom.window.history.replaceState(null, '', `/?payment=success&paymentKey=${PAYMENT_KEY}&orderId=${ORDER_ID}&amount=5000&paymentType=NORMAL`);
  mount({
    '/payments/confirm': { status: 202, data: { orderId: ORDER_ID, status: 'IN_PROGRESS' } },
    [`/payments/${ORDER_ID}`]: { data: { orderId: ORDER_ID, orderName: '크레딧 5,000', amount: 5000, status: 'IN_PROGRESS', method: null,
      approvedAt: null, canceledAt: null, failCode: null, failMessage: null } },
  });

  // when
  fireEvent.click(await screen.findByRole('button', { name: '결제 결과 다시 확인' }));

  // then: 화면이 그대로면 버튼이 고장 난 것처럼 보인다. 확인한 시각(KST)이 바뀌어야 눌렀다는 걸 안다
  assert.ok(await screen.findByText(/^아직 확인 중입니다\. 확인까지 몇 분 걸릴 수 있습니다\. \(마지막 확인 오[전후] \d{1,2}:\d{2}:\d{2}\)$/u));
  assert.ok(screen.getByRole('button', { name: '결제 결과 다시 확인' }));
});

test('토스가 결제 승인을 거절(400 PAY_CONFIRM_FAILED)하면 충전되지 않았다고 토스 거절 사유와 함께 알린다', async () => {
  // given: 결제 승인 거절. 백엔드는 data에 토스 거절 사유(PaymentRejectReason)를 담는다
  dom.window.history.replaceState(null, '', `/?payment=success&paymentKey=${PAYMENT_KEY}&orderId=${ORDER_ID}&amount=5000&paymentType=NORMAL`);

  // when
  mount({ '/payments/confirm': { status: 400, code: 'PAY_CONFIRM_FAILED', message: '결제 승인이 거절되었습니다.',
    data: { tossCode: 'REJECT_CARD_COMPANY', tossMessage: '카드사에서 승인을 거절했습니다.' } } });

  // then: 서버 공통 문구가 아니라 토스가 준 사유를 보여 줘야 사용자가 카드를 바꿀지 판단할 수 있다
  const alert = await screen.findByRole('alert');
  assert.equal(alert.textContent, '결제가 완료되지 않아 크레딧이 충전되지 않았습니다. 카드사에서 승인을 거절했습니다.');
});

test('결제 승인이 이미 처리된 주문(409 PAY_ALREADY_PROCESSED)이면 주문이 만료됐을 수 있다고 알리고 다시 충전하라고 안내한다', async () => {
  // given: 결제창을 30분 넘게 열어 둬서 주문이 만료(EXPIRED)된 뒤 결제 인증을 마치고 돌아왔다. 백엔드는 토스에 승인을 요청하지 않고 409로 답한다
  dom.window.history.replaceState(null, '', `/?payment=success&paymentKey=${PAYMENT_KEY}&orderId=${ORDER_ID}&amount=5000&paymentType=NORMAL`);

  // when
  mount({ '/payments/confirm': { status: 409, code: 'PAY_ALREADY_PROCESSED', message: '이미 처리된 결제입니다.', data: null } });

  // then: "이미 처리된 결제입니다"만으로는 만료된 사용자가 무슨 뜻인지 알 수 없다
  const alert = await screen.findByRole('alert');
  assert.equal(alert.textContent,
    '결제가 완료되지 않아 크레딧이 충전되지 않았습니다. 주문 유효 시간(30분)이 지났거나 이미 처리된 주문이라 결제를 승인하지 않았습니다. 다시 충전해 주세요.');
});

test('결제 인증 실패 주소로 돌아오면 저장해 둔 주문번호로 실패를 기록하고, 충전되지 않았다고 알리고, 주소의 쿼리를 지운다', async () => {
  // given: 결제하기를 누를 때 주문번호를 저장해 두었고, 사용자가 토스 결제창에서 결제를 취소해 failUrl(/?payment=fail)로 돌아왔다
  dom.window.sessionStorage.setItem('sour.payment.orderId', ORDER_ID);
  const message = '사용자에 의해 결제가 취소되었습니다.';
  dom.window.history.replaceState(null, '', `/?payment=fail&code=PAY_PROCESS_CANCELED&message=${encodeURIComponent(message)}&orderId=${ORDER_ID}`);

  // when
  const calls = mount({ '/payments/fail': { data: { orderId: ORDER_ID, status: 'ABORTED' } } });

  // then: 실패 기록은 failUrl의 orderId가 아니라 저장해 둔 주문번호로 보낸다 (토스는 일부 에러에서 orderId를 주지 않는다)
  const alert = await screen.findByRole('alert');
  assert.equal(alert.textContent, `결제가 완료되지 않아 크레딧이 충전되지 않았습니다. ${message}`);
  await waitFor(() => assert.ok(calls.some((call) => call.path === '/payments/fail')));
  assert.deepEqual(calls.filter((call) => call.path === '/payments/fail'), [{ path: '/payments/fail', method: 'POST',
    body: JSON.stringify({ orderId: ORDER_ID, code: 'PAY_PROCESS_CANCELED', message }) }]);
  assert.equal(dom.window.location.search, '');
});

test('결제 결과 화면에서 상점으로 돌아가기를 누르면 게임 화면으로 돌아가 상점을 연다', async () => {
  // given: 결제 승인이 끝나 충전 결과를 보고 있다
  dom.window.history.replaceState(null, '', `/?payment=success&paymentKey=${PAYMENT_KEY}&orderId=${ORDER_ID}&amount=5000&paymentType=NORMAL`);
  mount();
  await screen.findByText('5,000 크레딧을 충전했습니다.');

  // when
  fireEvent.click(screen.getByRole('button', { name: '상점으로 돌아가기' }));

  // then: 충전한 크레딧을 바로 쓸 수 있게 크레딧 충전 화면과 같이 상점으로 돌아간다
  assert.ok(await screen.findByRole('dialog', { name: '캠퍼스 잡화점' }));
});

test('결제 인증 실패 화면에서 상점으로 돌아가기를 누르면 게임 화면으로 돌아가 상점을 연다', async () => {
  // given: 토스 결제창에서 결제를 취소해 failUrl로 돌아와 실패 안내를 보고 있다
  dom.window.sessionStorage.setItem('sour.payment.orderId', ORDER_ID);
  dom.window.history.replaceState(null, '', `/?payment=fail&code=PAY_PROCESS_CANCELED&message=${encodeURIComponent('사용자에 의해 결제가 취소되었습니다.')}&orderId=${ORDER_ID}`);
  mount({ '/payments/fail': { data: { orderId: ORDER_ID, status: 'ABORTED' } } });
  await screen.findByRole('alert');

  // when
  fireEvent.click(screen.getByRole('button', { name: '상점으로 돌아가기' }));

  // then: 다시 충전하거나 상점을 이어서 쓸 수 있게 상점으로 돌아간다
  assert.ok(await screen.findByRole('dialog', { name: '캠퍼스 잡화점' }));
});
