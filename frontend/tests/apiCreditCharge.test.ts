import assert from 'node:assert/strict';
import { after, afterEach, test } from 'node:test';
import { registerHooks } from 'node:module';
import React from 'react';
import { JSDOM } from 'jsdom';
import { assertAbsent } from './helpers/domAssert';

// 토스 SDK 호출 기록. 가짜 SDK(아래)가 여기에 [함수 이름, 인자]를 쌓는다
const tossCalls: unknown[] = [];
Object.assign(globalThis, { __tossCalls: tossCalls });
// 토스 SDK를 토스 서버에 접속하지 않고 호출만 기록하는 가짜로 바꾼다.
// globalThis.__tossRequestError가 있으면 requestPayment가 그 에러로 실패한다 (토스는 약관 미동의·결제창 취소를 이렇게 알린다)
const FAKE_TOSS_SDK = `
export const ANONYMOUS = '@@ANONYMOUS';
export async function loadTossPayments(clientKey) {
  const log = globalThis.__tossCalls;
  log.push(['loadTossPayments', clientKey]);
  return { widgets(params) {
    log.push(['widgets', params]);
    return {
      async setAmount(amount) { log.push(['setAmount', amount]); },
      async renderPaymentMethods(options) { log.push(['renderPaymentMethods', options]); return {}; },
      async renderAgreement(options) { log.push(['renderAgreement', options]); return {}; },
      async requestPayment(options) {
        log.push(['requestPayment', options]);
        if (globalThis.__tossRequestError) throw globalThis.__tossRequestError;
      },
    };
  } };
}`;
// 화면이 import하는 이미지 파일과 토스 SDK를 가짜 모듈로 바꾼다 (이미지는 apiPurchaseHistory.test.ts와 같음)
const assets = registerHooks({ load(url, context, nextLoad) {
  if (/\.(jpg|png|webp|svg)(\?.*)?$/.test(url)) return { format: 'module', source: 'export default "/asset";', shortCircuit: true };
  if (url.includes('/@tosspayments/tosspayments-sdk/')) return { format: 'module', source: FAKE_TOSS_SDK, shortCircuit: true };
  return nextLoad(url, context);
} });
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost', pretendToBeVisual: true });
for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true,
})) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
const { render, screen, fireEvent, cleanup, waitFor } = await import('@testing-library/react');
const { ApiProvider } = await import('../src/api/ApiProvider');
const { createApiClient } = await import('../src/api/client');
const { createQueryClient } = await import('../src/api/queryClient');
const { CreditChargeScreenPhone } = await import('../src/components/CreditChargeScreenPhone');
const clients: Array<ReturnType<typeof createQueryClient>> = [];
afterEach(() => {
  cleanup();
  tossCalls.length = 0;
  delete (globalThis as { __tossRequestError?: unknown }).__tossRequestError;
  for (const client of clients.splice(0)) {
    // MutationCache.clear()는 주문 생성 요청 기록을 지우면서 5분짜리 정리 타이머를 남겨 node가 끝나지 않는다.
    // destroy()로 타이머까지 끈다 (apiSignup.test.ts와 같은 방식)
    for (const mutation of client.getMutationCache().getAll()) mutation.destroy();
    client.clear();
  }
});
after(() => { assets.deregister(); dom.window.close(); });

const ORDER_ID = 'b6f1e2d3-8a7c-4b5e-9f0a-1c2d3e4f5a6b';
const CLIENT_KEY = 'test_gck_for_unit_test';
const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ code: 'SUCCESS', message: '성공', data }), { status });
interface Call { path: string; method?: string; body?: BodyInit | null }

// 충전 화면만 띄운다 (기본은 로그인한 회원). 서버 응답은 respond가 정하고, 나간 요청은 calls에 쌓인다
function mount(respond: (path: string) => Response,
  { signedIn = true, onGoToLogin = () => {} }: { signedIn?: boolean; onGoToLogin?: () => void } = {}) {
  const calls: Call[] = [];
  const client = createApiClient({ fetch: (async (input, init) => {
    const path = String(input);
    calls.push({ path, method: init?.method, body: init?.body });
    return respond(path);
  }) as typeof fetch });
  if (signedIn) client.session.signIn('member');
  const queryClient = createQueryClient(); clients.push(queryClient);
  render(React.createElement(ApiProvider, { client, queryClient,
    children: React.createElement(CreditChargeScreenPhone, { onBack: () => {}, onGoToLogin, tossClientKey: CLIENT_KEY }) }));
  return calls;
}

// 충전 화면의 환불 불가 동의 체크박스 이름
const AGREEMENT = '[필수] 위 크레딧 환불 정책을 확인했으며 이에 동의합니다.';

// 환불 불가에 동의하고 금액 버튼을 눌러 그 금액으로 주문을 만든다
function chooseAmount(label: string) {
  const agreement = screen.getByRole('checkbox', { name: AGREEMENT }) as HTMLInputElement;
  if (!agreement.checked) fireEvent.click(agreement);
  fireEvent.click(screen.getByRole('button', { name: label }));
}

test('충전 금액을 고르면 그 금액으로 주문을 만들고 서버가 준 주문 이름과 금액을 보여 준다', async () => {
  // given: 서버는 5,000원 주문을 만들어 201로 응답한다
  const calls = mount(() => ok({ orderId: ORDER_ID, orderName: '크레딧 5,000', amount: 5000 }, 201));

  // when
  chooseAmount('5,000원');

  // then
  await screen.findByText('크레딧 5,000 · 5,000원');
  assert.deepEqual(calls, [{ path: '/api/v1/payments', method: 'POST', body: JSON.stringify({ amount: 5000 }) }]);
});

test('환불 불가에 동의하지 않고 금액을 누르면 주문을 만들지 않는다', async () => {
  // given: 서버는 주문을 만들 수 있지만 사용자는 아직 동의 체크박스를 누르지 않았다
  const calls = mount(() => ok({ orderId: ORDER_ID, orderName: '크레딧 5,000', amount: 5000 }, 201));

  // when
  fireEvent.click(screen.getByRole('button', { name: '5,000원' }));
  await new Promise((resolve) => setTimeout(resolve, 0));

  // then
  for (const label of ['2,500원', '5,000원', '10,000원']) assert.equal((screen.getByRole('button', { name: label }) as HTMLButtonElement).disabled, true, label);
  assert.equal((screen.getByRole('checkbox', { name: AGREEMENT }) as HTMLInputElement).checked, false);
  assert.deepEqual(calls, []);
});

test('충전 화면을 열면 동의 체크박스 위에 크레딧 환불 정책을 보여 주고 체크박스가 그 정책을 설명으로 가리킨다', () => {
  // given
  mount(() => ok({ orderId: ORDER_ID, orderName: '크레딧 5,000', amount: 5000 }, 201));

  // when
  const policy = screen.getByRole('region', { name: '크레딧 환불 정책' });
  const agreement = screen.getByRole('checkbox', { name: AGREEMENT });

  // then
  assert.match(policy.textContent ?? '', /환불·결제 취소가 불가능/);
  const description = document.getElementById(agreement.getAttribute('aria-describedby') ?? '');
  assert.ok(description && policy.contains(description), '체크박스는 정책 본문을 aria-describedby로 가리켜야 합니다.');
  assert.ok(policy.compareDocumentPosition(agreement) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING, '정책을 먼저 읽고 동의하도록 정책이 체크박스 위에 있어야 합니다.');
});

test('주문을 만들지 못하면 서버 오류 메시지를 보여 주고 금액을 다시 고를 수 있다', async () => {
  // given: 서버가 500 COMMON_INTERNAL_ERROR로 응답한다 (ErrorCode.java의 문구 그대로)
  mount(() => new Response(JSON.stringify({ code: 'COMMON_INTERNAL_ERROR', message: '서버 오류가 발생했습니다.', data: null }), { status: 500 }));

  // when
  chooseAmount('5,000원');

  // then
  const alert = await screen.findByRole('alert');
  assert.equal(alert.textContent, '주문을 만들지 못했습니다. 서버 오류가 발생했습니다.');
  assert.equal((screen.getByRole('button', { name: '5,000원' }) as HTMLButtonElement).disabled, false);
});

test('로그인하지 않았으면 충전 금액 대신 로그인 안내를 보여 주고 로그인 버튼으로 로그인 화면에 간다', async () => {
  // given: 로그인하지 않은 방문자. 주문 생성 API는 로그인이 필요하다
  let wentToLogin = false;
  const calls = mount(() => ok(null), { signedIn: false, onGoToLogin: () => { wentToLogin = true; } });

  // when
  fireEvent.click(screen.getByRole('button', { name: '로그인' }));

  // then
  assert.ok(screen.getByText('크레딧을 충전하려면 로그인해 주세요.'));
  assertAbsent(screen.queryByRole('button', { name: '5,000원' }));
  assert.equal(wentToLogin, true);
  assert.deepEqual(calls, []);
});

test('주문을 만들면 그 주문 금액으로 결제위젯(결제수단·약관)을 비회원 구매자로 그린다', async () => {
  // given: 서버는 5,000원 주문을 만든다
  mount(() => ok({ orderId: ORDER_ID, orderName: '크레딧 5,000', amount: 5000 }, 201));

  // when
  chooseAmount('5,000원');

  // then: 토스 결제위젯 주문서형 순서 (setAmount → 결제수단 UI → 약관 UI). customerKey는 ANONYMOUS
  await waitFor(() => assert.equal(tossCalls.length, 5));
  assert.deepEqual(tossCalls, [
    ['loadTossPayments', CLIENT_KEY],
    ['widgets', { customerKey: '@@ANONYMOUS' }],
    ['setAmount', { currency: 'KRW', value: 5000 }],
    ['renderPaymentMethods', { selector: '#payment-method', variantKey: 'DEFAULT' }],
    ['renderAgreement', { selector: '#agreement', variantKey: 'AGREEMENT' }],
  ]);
});

test('결제하기를 누르면 주문 생성 때 받은 주문번호를 failUrl에 담아 그 주문으로 토스 결제 인증을 시작한다', async () => {
  // given: 5,000원 주문을 만들어 결제위젯이 그려진 상태
  mount(() => ok({ orderId: ORDER_ID, orderName: '크레딧 5,000', amount: 5000 }, 201));
  chooseAmount('5,000원');

  // when
  fireEvent.click(await screen.findByRole('button', { name: '5,000원 결제하기' }));

  // then: 토스는 일부 에러에서 failUrl에 orderId를 주지 않으므로, 실패 기록에 쓸 주문번호를 우리가 failUrl에 넣는다. 따로 저장하지 않는다
  await waitFor(() => assert.equal(tossCalls.length, 6));
  assert.deepEqual(tossCalls[5], ['requestPayment', { orderId: ORDER_ID, orderName: '크레딧 5,000',
    successUrl: 'http://localhost/?payment=success', failUrl: `http://localhost/?payment=fail&orderId=${ORDER_ID}` }]);
  assert.equal(window.sessionStorage.length, 0);
});

test('토스가 결제 요청을 막으면(약관 미동의) 토스 안내를 보여 주고 같은 주문으로 다시 결제할 수 있게 둔다', async () => {
  // given: 5,000원 주문의 결제위젯이 그려졌고, 구매자가 필수 약관 동의를 껐다 (토스가 requestPayment를 이 에러로 실패시킨다)
  const calls = mount(() => ok({ orderId: ORDER_ID, orderName: '크레딧 5,000', amount: 5000 }, 201));
  chooseAmount('5,000원');
  const pay = await screen.findByRole('button', { name: '5,000원 결제하기' });
  Object.assign(globalThis, { __tossRequestError: Object.assign(new Error('필수 약관에 동의해주세요.'), { code: 'NEED_AGREEMENT_WITH_REQUIRED_TERMS' }) });

  // when
  fireEvent.click(pay);

  // then: 약관에 동의하면 같은 주문으로 결제할 수 있으므로 주문을 실패로 기록하지 않고 결제하기 버튼을 남긴다
  const alert = await screen.findByRole('alert');
  assert.equal(alert.textContent, '필수 약관에 동의해주세요.');
  assert.ok(screen.getByRole('button', { name: '5,000원 결제하기' }));
  assert.ok(!calls.some((call) => call.path.endsWith('/payments/fail')));
});

test('구매자가 토스 결제창을 닫으면(취소) 실패를 기록하고 충전되지 않았다고 알리고, 닫힌 주문의 결제하기를 없앤다', async () => {
  // given: 5,000원 주문의 결제위젯이 그려졌고, 구매자가 결제창을 열었다가 닫는다 (PC 결제창은 failUrl로 가지 않고 requestPayment가 USER_CANCEL로 실패한다)
  const calls = mount((path) => path.endsWith('/payments/fail')
    ? ok({ orderId: ORDER_ID, status: 'ABORTED' })
    : ok({ orderId: ORDER_ID, orderName: '크레딧 5,000', amount: 5000 }, 201));
  chooseAmount('5,000원');
  const pay = await screen.findByRole('button', { name: '5,000원 결제하기' });
  Object.assign(globalThis, { __tossRequestError: Object.assign(new Error('취소되었습니다.'), { code: 'USER_CANCEL' }) });

  // when
  fireEvent.click(pay);

  // then: 실패로 닫힌 주문은 결제 승인이 409로 막히므로, 결제하기를 없애 금액을 다시 골라 새 주문으로 결제하게 한다
  const alert = await screen.findByRole('alert');
  assert.equal(alert.textContent, '결제가 완료되지 않아 크레딧이 충전되지 않았습니다. 취소되었습니다.');
  await waitFor(() => assert.ok(calls.some((call) => call.path.endsWith('/payments/fail'))));
  assert.deepEqual(calls.filter((call) => call.path.endsWith('/payments/fail')).map((call) => ({ method: call.method, body: call.body })),
    [{ method: 'POST', body: JSON.stringify({ orderId: ORDER_ID, code: 'USER_CANCEL', message: '취소되었습니다.' }) }]);
  assertAbsent(screen.queryByRole('button', { name: '5,000원 결제하기' }));
});
