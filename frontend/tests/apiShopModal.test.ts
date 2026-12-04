import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { after, afterEach, test } from 'node:test';
import React from 'react';
import { JSDOM } from 'jsdom';
import type { ItemShopView } from '../src/hooks/useItemShop';
import { installDialogStub } from './helpers/dialogStub';
import { stubMatchMedia } from './helpers/matchMedia';
import { assertAbsent, assertSameNode } from './helpers/domAssert';

const assets = registerHooks({ load(url, context, nextLoad) {
  if (/\/api\/mode\.ts$/.test(url)) return { format: 'module', source: 'export const API_MODE = "api"; export function selectByMode(impl) { return impl.api; }', shortCircuit: true };
  if (/\.(jpg|png|webp|svg)(\?.*)?$/.test(url)) return { format: 'module', source: 'export default "/asset";', shortCircuit: true };
  return nextLoad(url, context);
} });
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true }))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
installDialogStub(dom.window);
dom.window.HTMLElement.prototype.scrollIntoView = function () {};
const { render, cleanup, fireEvent, screen, within, waitFor, act } = await import('@testing-library/react');
const { GAME_WIDE_QUERY } = await import('../src/utils/deviceMode');
const { default: App } = await import('../src/App');
const { ApiProvider } = await import('../src/api/ApiProvider');
const { createApiClient } = await import('../src/api/client');
const { createQueryClient } = await import('../src/api/queryClient');
const { userKeys } = await import('../src/api/users');
const { soundManager } = await import('../src/utils/sound');
const { ShopScreenPhone } = await import('../src/components/ShopScreenPhone');
const { ItemShopProvider } = await import('../src/hooks/useItemShop');
soundManager.enabled = false;
const profile = { id: 30, nickname: '학생', email: 'test@example.test', role: 'USER', status: 'ACTIVE', profileImageUrl: null,
  university: { id: 8, name: '한양대학교', logoUrl: null }, department: { id: 1, name: '공학과' },
  clicker: { level: 1, clickPower: 1, nextLevelRequiredScore: 10 }, totalContribScore: 1000, totalAttackScore: 0, creditBalance: 1100 };
const item = { id: 711, name: '아메리카노', content: '효과', type: 'MULTIPLIER', payType: 'CONTRIBUTION', price: 250, durationSeconds: 60 };
// 크레딧 상품 (V24 시드와 같은 이름·가격)
const schoolLogo = { id: 712, name: '학교 로고 변경권', content: '우리 학교 로고 변경', type: 'LOGO_UNIVERSITY', payType: 'CREDIT', price: 10000, durationSeconds: null };
// 내 결제 내역 (서버가 생성 시각 최신순으로 준다). 결제수단은 DONE·CANCELED일 때만 있다
const payments = [
  { orderId: 'b6f1e2d3-8a7c-4b5e-9f0a-1c2d3e4f5a6b', orderName: '크레딧 5,000', amount: 5000, status: 'DONE', method: '카드', createdAt: '2026-12-02T22:00:00+09:00' },
  { orderId: 'c7a2f3e4-9b8d-4c6f-8a1b-2d3e4f5a6b7c', orderName: '크레딧 2,500', amount: 2500, status: 'ABORTED', method: null, createdAt: '2026-12-02T21:30:00+09:00' },
];
const clients: Array<ReturnType<typeof createQueryClient>> = [];
afterEach(() => { cleanup(); for (const client of clients.splice(0)) client.clear(); });
after(() => { assets.deregister(); dom.window.close(); });
// 내 크레딧 내역 (최신순). 5,000 충전 뒤 로고 변경권(3,900)을 사서 잔액이 내 정보(profile)와 같은 1,100이다
const credits = [
  { creditHistoryId: 2, type: 'USE', amount: 3900, balanceAfter: 1100, item: { id: 5, name: '학교 로고 변경권' }, orderId: null,
    createdAt: '2026-12-03T10:05:00+09:00' },
  { creditHistoryId: 1, type: 'CHARGE', amount: 5000, balanceAfter: 5000, item: null, orderId: 'b6f1e2d3-8a7c-4b5e-9f0a-1c2d3e4f5a6b',
    createdAt: '2026-12-03T10:00:00+09:00' },
];
// paymentList·creditList: 내 결제 내역·크레딧 내역 전체. /payments/me와 /credits/me/history는 page 쿼리에 맞춰 20건씩 잘라 준다
function mount(wideQuery?: EventTarget & { matches: boolean }, buy?: () => Promise<Response>, paymentList = payments, creditList = credits) {
  if (wideQuery) Object.defineProperty(dom.window, 'matchMedia', { configurable: true, value: (query: string) => query === GAME_WIDE_QUERY ? wideQuery : Object.assign(new dom.window.EventTarget(), { matches: false }) });
  else stubMatchMedia(dom.window as unknown as Window, []);
  const client = createApiClient({ fetch: (async (input) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname.replace(/^\/api\/v1/u, '');
    if (path.endsWith('/purchase') && buy) return buy();
    const page = Number(url.searchParams.get('page') ?? 0);
    const responses: Record<string, unknown> = { '/users/me': profile,
      '/map/universities': [{ rank: 1, universityId: 5, name: '서울대학교', logoUrl: null, totalScore: 100, libraries: [] }],
      '/universities/5': { id: 5, name: '서울대학교', logoUrl: null, totalScore: 100, rank: 1, rankChange: 0,
        memberCount: 1, topDepartments: [], topContributors: [], isMyUniversity: false, isMyAlly: false },
      '/clickers': [], '/items/me/active': null, '/items': [item, schoolLogo], '/alliances/me': null, '/rankings/universities': { items: [], myUniversity: null, hasNext: false, page: 0, size: 20, totalCount: 0 },
      '/payments/me': { items: paymentList.slice(page * 20, page * 20 + 20), page, size: 20, totalCount: paymentList.length,
        hasNext: (page + 1) * 20 < paymentList.length },
      '/credits/me/history': { items: creditList.slice(page * 20, page * 20 + 20), page, size: 20, totalCount: creditList.length,
        hasNext: (page + 1) * 20 < creditList.length, creditBalance: creditList[0]?.balanceAfter ?? 0 } };
    return path in responses ? Response.json({ code: 'SUCCESS', message: '', data: responses[path] })
      : Response.json({ code: 'NOT_FOUND', message: 'No fixture' }, { status: 404 });
  }) as typeof fetch });
  const queryClient = createQueryClient(); clients.push(queryClient);
  const defaults = queryClient.getDefaultOptions();
  queryClient.setDefaultOptions({ ...defaults, queries: { ...defaults.queries, gcTime: Infinity } });
  client.session.signIn('test'); queryClient.setQueryData(userKeys.me, profile);
  render(React.createElement(ApiProvider, { client, queryClient, children: React.createElement(App) }));
  return client;
}

test('API 상점은 캠퍼스 위 대화상자로 열리고 닫으면 버튼으로 돌아간다', async () => {
  mount();
  const campus = screen.getByRole('button', { name: '캠퍼스 클릭 영역' });
  const opener = screen.getByRole('navigation', { name: '주요 메뉴' }).querySelector('button')!;
  opener.focus(); fireEvent.click(opener);
  const shop = await screen.findByRole('dialog', { name: '캠퍼스 잡화점' });
  assert.equal(campus.isConnected, true);
  assert.equal(screen.getByRole('navigation', { name: '주요 메뉴', hidden: true }).querySelector('[aria-current="page"]')?.textContent?.trim(), '캠퍼스');
  await waitFor(() => assert.ok(within(shop).getByRole('button', { name: '아메리카노 구매 선택' })));
  fireEvent(shop, new dom.window.Event('cancel', { bubbles: false, cancelable: true }));
  assert.equal(document.querySelector('dialog[aria-label="캠퍼스 잡화점"]') === null, true);
  assert.equal(document.activeElement === opener, true);
});

test('상점 헤더는 잔액과 작업을 각각 오른쪽 정렬된 별도 줄로 묶는다', async () => {
  mount();
  fireEvent.click(screen.getByRole('navigation', { name: '주요 메뉴' }).querySelector('button')!);
  const shop = await screen.findByRole('dialog', { name: '캠퍼스 잡화점' });
  const heading = within(shop).getByRole('heading', { name: '캠퍼스 잡화점' });
  const header = heading.parentElement;
  assert.ok(header);
  assert.equal(header.tagName, 'HEADER');
  assert.equal(header.children.length, 2);
  const group = header.children[1];
  for (const name of ['ml-auto', 'max-w-full', 'flex-col', 'items-end']) assert.ok(group.classList.contains(name));
  assert.equal(group.children.length, 2);
  const [balanceRow, actionRow] = Array.from(group.children);
  for (const row of [balanceRow, actionRow]) {
    assert.ok(row.classList.contains('flex-wrap'));
    assert.ok(row.classList.contains('justify-end'));
  }
  assert.deepEqual(Array.from(balanceRow.children, (node) => node.tagName), ['P', 'P']);
  assert.deepEqual(Array.from(balanceRow.children, (node) => node.textContent), ['보유 기여도 1,000점', '보유 크레딧 1,100']);
  assert.equal(balanceRow.querySelectorAll('button').length, 0);
  assert.deepEqual(Array.from(actionRow.children, (node) => node.tagName), ['BUTTON', 'BUTTON', 'BUTTON']);
  assert.deepEqual(Array.from(actionRow.children, (node) => node.textContent), ['크레딧 충전', '크레딧 내역', '구매 내역']);
  assert.equal(actionRow.querySelectorAll('p').length, 0);
});

test('상점 헤더는 작업 콜백이 없으면 빈 작업 줄을 만들지 않는다', () => {
  const shop: ItemShopView = {
    items: [], catalogNotice: null, reloadCatalog: () => {}, effect: undefined, effectNotice: null, effectChecking: false,
    reloadEffect: () => {}, registerEffectPanel: () => () => {}, pauseEffectRefresh: () => () => {}, effectRefreshPaused: false, effectFetching: false, effectNextRefreshAt: null,
    balance: 100, creditBalance: 0, creditShortage: false, pending: false, error: null, status: null, receipt: null, disabledReason: () => null,
    purchase: () => {}, reconcile: null,
  };
  render(React.createElement(ItemShopProvider, { value: shop, children: React.createElement(ShopScreenPhone, { embedded: true, onNavigateTab: () => {} }) }));
  const header = screen.getByRole('heading', { name: '캠퍼스 잡화점' }).parentElement;
  assert.ok(header);
  const group = header.children[1];
  assert.equal(group.children.length, 1);
  assert.equal(group.querySelectorAll('button').length, 0);
  assert.equal(group.querySelectorAll('p').length, 2);
});

test('구매 확인과 진열대는 wide 전환에도 유지되고 제거된 진입점 대신 새 상점 버튼에 초점이 돌아간다', async () => {
  const wide = Object.assign(new dom.window.EventTarget(), { matches: false });
  mount(wide);
  const opener = screen.getByRole('navigation', { name: '주요 메뉴' }).querySelector('button')!;
  opener.focus(); fireEvent.click(opener);
  const shop = await screen.findByRole('dialog', { name: '캠퍼스 잡화점' });
  const card = await within(shop).findByRole('button', { name: '아메리카노 구매 선택' });
  fireEvent.click(card);
  const confirm = screen.getByRole('dialog', { name: '구매 확인 · 아메리카노' });
  assert.ok(confirm.hasAttribute('open'));
  act(() => { wide.matches = true; wide.dispatchEvent(new dom.window.Event('change')); });
  assert.equal(screen.getByRole('dialog', { name: '캠퍼스 잡화점', hidden: true }) === shop, true);
  assert.equal(screen.getByRole('dialog', { name: '구매 확인 · 아메리카노' }) === confirm, true);
  assert.equal(within(shop).getByRole('button', { name: '아메리카노 구매 선택', hidden: true }) === card, true);
  assert.match(shop.className, /bottom-sheet-dialog--center/);
  fireEvent(confirm, new dom.window.Event('cancel', { bubbles: true, cancelable: true }));
  assert.equal(shop.isConnected, true, '중첩 구매 확인 cancel은 상점을 닫지 않는다');
  fireEvent(confirm, new dom.window.Event('close'));
  assert.equal(screen.queryByRole('dialog', { name: '구매 확인 · 아메리카노' }) === null, true);
  assert.equal(shop.isConnected, true);
  fireEvent(shop, new dom.window.Event('cancel', { bubbles: false, cancelable: true }));
  assert.equal(shop.isConnected, false);
  assert.equal(document.activeElement?.textContent?.trim() === '상점', true);
});

test('구매 확인 중에만 방문을 막으며 방문 화면 위에서 상점을 닫아도 방문이 유지된다', async () => {
  const wide = Object.assign(new dom.window.EventTarget(), { matches: true });
  mount(wide);
  fireEvent.click(await screen.findByRole('button', { name: /^학교 목록 펼치기/ }));
  const list = await screen.findByRole('region', { name: '학교 목록' });
  fireEvent.click(await within(list).findByRole('button', { name: '서울대학교' }));
  const menuBtn = screen.getByRole('button', { name: '선택한 학교 서울대학교 메뉴' });
  assert.equal(menuBtn.hasAttribute('aria-describedby'), false);
  const nav = screen.getByRole('navigation', { name: '캠퍼스 메뉴' });
  const shopButton = within(nav).getByRole('button', { name: '상점' });
  fireEvent.click(shopButton);
  const shop = await screen.findByRole('dialog', { name: '캠퍼스 잡화점' });
  assert.equal(shopButton.getAttribute('aria-current'), 'page');
  fireEvent.click(await within(shop).findByRole('button', { name: '아메리카노 구매 선택' }));
  const reason = '아이템 구매 확인을 닫은 뒤 방문할 수 있습니다.';
  await waitFor(() => assert.equal(menuBtn.hasAttribute('aria-describedby'), true));
  assert.equal(document.body.textContent?.includes(reason), true);
  const confirm = screen.getByRole('dialog', { name: '구매 확인 · 아메리카노' });
  fireEvent(confirm, new dom.window.Event('cancel', { bubbles: true, cancelable: true }));
  fireEvent(confirm, new dom.window.Event('close'));
  await waitFor(() => assert.equal(menuBtn.hasAttribute('aria-describedby'), false));
  assert.equal(document.body.textContent?.includes(reason), false);
  fireEvent(shop, new dom.window.Event('cancel', { cancelable: true }));
  assert.equal(shopButton.hasAttribute('aria-current'), false);
  fireEvent.click(menuBtn);
  fireEvent.click(within(screen.getByRole('region', { name: '서울대학교 학교 메뉴' })).getByRole('button', { name: '캠퍼스 방문' }));
  const tag = await screen.findByTestId('visit-tag');
  const visitShop = screen.getByRole('navigation', { name: '캠퍼스 메뉴' });
  fireEvent.click(within(visitShop).getByRole('button', { name: '상점' }));
  const dialog = await screen.findByRole('dialog', { name: '캠퍼스 잡화점' });
  fireEvent(dialog, new dom.window.Event('cancel', { cancelable: true }));
  assert.equal(tag.isConnected, true);
});

test('구매 요청 중 상점을 닫아도 응답을 처리하고 다시 연 상점에 결과를 표시한다', async () => {
  let resolve!: (value: Response) => void;
  let started = false;
  mount(undefined, () => { started = true; return new Promise((done) => { resolve = done; }); });
  const opener = screen.getByRole('navigation', { name: '주요 메뉴' }).querySelector('button')!;
  fireEvent.click(opener);
  const shop = await screen.findByRole('dialog', { name: '캠퍼스 잡화점' });
  fireEvent.click(await within(shop).findByRole('button', { name: '아메리카노 구매 선택' }));
  const confirm = screen.getByRole('dialog', { name: '구매 확인 · 아메리카노' });
  const submit = await within(confirm).findByRole('button', { name: '250점 구매 및 사용' });
  await waitFor(() => assert.equal(submit.hasAttribute('disabled'), false));
  fireEvent.submit(submit.closest('form')!);
  await waitFor(() => assert.equal(started, true));
  fireEvent(confirm, new dom.window.Event('close'));
  fireEvent(shop, new dom.window.Event('cancel', { cancelable: true }));
  assert.equal(shop.isConnected, false);
  await act(async () => { resolve(Response.json({ code: 'SUCCESS', message: '', data: {
    userItemId: 1, item: { id: 711, name: '아메리카노', payType: 'CONTRIBUTION' }, price: 250,
    expiredAt: '2030-01-01T00:00:00Z', myContribScore: 750, myCreditBalance: 0,
  } }, { status: 201 })); });
  fireEvent.click(opener);
  const reopened = await screen.findByRole('dialog', { name: '캠퍼스 잡화점' });
  await within(reopened).findByText('보유 기여도 750점');
  assertAbsent(within(reopened).queryByText(/아메리카노 구매 완료/));
});

test('상점 기여도 심볼과 구매 내역 왕복, 닫은 뒤 초점 복귀', async () => {
  mount();
  const opener = screen.getByRole('navigation', { name: '주요 메뉴' }).querySelector('button')!;
  opener.focus(); fireEvent.click(opener);
  const shop = await screen.findByRole('dialog', { name: '캠퍼스 잡화점' });
  const balance = within(shop).getByText('보유 기여도 1,000점');
  assert.equal(balance.querySelectorAll('svg[aria-hidden="true"]').length, 1);
  assert.equal(balance.firstElementChild?.tagName.toLowerCase(), 'svg');
  fireEvent.click(within(shop).getByRole('button', { name: '구매 내역' }));
  assert.equal(shop.isConnected, false);
  await screen.findByRole('heading', { name: '아이템 구매 내역', level: 1 });
  fireEvent.click(screen.getByRole('button', { name: '상점으로 돌아가기' }));
  const reopened = await screen.findByRole('dialog', { name: '캠퍼스 잡화점' });
  assertSameNode(document.activeElement, within(reopened).getByRole('button', { name: /닫기/ }));
  fireEvent(reopened, new dom.window.Event('cancel', { cancelable: true }));
  assert.equal(document.activeElement === document.body, false);
  assert.equal(document.activeElement?.textContent?.trim(), '상점');
  assert.ok(screen.getByRole('button', { name: '캠퍼스 클릭 영역' }));
});

test('방문 중 상점에서 구매 내역을 보면 돌아올 때 내 캠퍼스를 연다', async () => {
  const wide = Object.assign(new dom.window.EventTarget(), { matches: true });
  mount(wide);
  fireEvent.click(await screen.findByRole('button', { name: /^학교 목록 펼치기/ }));
  const list = await screen.findByRole('region', { name: '학교 목록' });
  fireEvent.click(await within(list).findByRole('button', { name: '서울대학교' }));
  fireEvent.click(screen.getByRole('button', { name: '선택한 학교 서울대학교 메뉴' }));
  fireEvent.click(within(screen.getByRole('region', { name: '서울대학교 학교 메뉴' })).getByRole('button', { name: '캠퍼스 방문' }));
  await screen.findByTestId('visit-tag');
  fireEvent.click(within(screen.getByRole('navigation', { name: '캠퍼스 메뉴' })).getByRole('button', { name: '상점' }));
  fireEvent.click(within(await screen.findByRole('dialog', { name: '캠퍼스 잡화점' })).getByRole('button', { name: '구매 내역' }));
  fireEvent.click(await screen.findByRole('button', { name: '상점으로 돌아가기' }));
  await screen.findByRole('dialog', { name: '캠퍼스 잡화점' });
  assertAbsent(screen.queryByTestId('visit-tag'));
  assert.ok(document.querySelector('[data-game-layout="my-campus"]'));
});

test('세션 종료는 상점 대화상자를 닫는다', async () => {
  const client = mount();
  fireEvent.click(screen.getByRole('navigation', { name: '주요 메뉴' }).querySelector('button')!);
  const shop = await screen.findByRole('dialog', { name: '캠퍼스 잡화점' });
  act(() => client.session.signOut());
  assert.equal(shop.isConnected, false);
});

test('상점 헤더에 내 정보의 보유 크레딧을 표시한다', async () => {
  // given: 내 정보(profile)의 보유 크레딧 1,100
  mount();
  const opener = screen.getByRole('navigation', { name: '주요 메뉴' }).querySelector('button')!;

  // when
  fireEvent.click(opener);

  // then
  const shop = await screen.findByRole('dialog', { name: '캠퍼스 잡화점' });
  assert.ok(within(shop).getByText('보유 크레딧 1,100'));
});

test('상점에서 크레딧 충전을 누르면 충전 금액 3개를 보여 주고, 상점으로 돌아가면 상점을 다시 연다', async () => {
  // given
  mount();
  fireEvent.click(screen.getByRole('navigation', { name: '주요 메뉴' }).querySelector('button')!);
  const shop = await screen.findByRole('dialog', { name: '캠퍼스 잡화점' });

  // when
  fireEvent.click(within(shop).getByRole('button', { name: '크레딧 충전' }));

  // then: 충전 금액은 백엔드 ChargeAmount의 세 가지
  await screen.findByRole('heading', { name: '크레딧 충전', level: 1 });
  for (const label of ['2,500원', '5,000원', '10,000원']) assert.ok(screen.getByRole('button', { name: label }));
  fireEvent.click(screen.getByRole('button', { name: '상점으로 돌아가기' }));
  assert.ok(await screen.findByRole('dialog', { name: '캠퍼스 잡화점' }));
});
// 결제 내역 화면을 연다. 결제 상세(실패·만료·확인 중)는 문제가 생겼을 때만 보므로 프로필 메뉴의 내 정보 화면에서 들어간다
async function openPaymentHistory() {
  document.querySelector('summary')!.click();
  fireEvent.click(screen.getByRole('button', { name: '내 정보' }));
  fireEvent.click(await screen.findByRole('button', { name: '결제 내역' }));
}

test('내 정보에서 결제 내역을 누르면 크레딧 결제 내역을 최신순으로 상태와 함께 보여 준다', async () => {
  // given: 결제 2건 (충전 완료 5,000원, 결제 실패 2,500원)
  mount();

  // when
  await openPaymentHistory();

  // then: 서버가 준 순서 그대로, 주문명·금액·상태를 보여 준다. 실패한 결제에는 결제수단이 없다
  await screen.findByRole('heading', { name: '크레딧 결제 내역', level: 1 });
  const rows = within(await screen.findByRole('list', { name: '결제 내역' })).getAllByRole('listitem');
  assert.equal(rows.length, 2);
  for (const text of ['크레딧 5,000', '5,000원', '충전 완료', '카드']) assert.ok(rows[0].textContent?.includes(text), text);
  for (const text of ['크레딧 2,500', '2,500원', '결제 실패']) assert.ok(rows[1].textContent?.includes(text), text);
});

test('결제 내역이 20건을 넘으면 다음 페이지로 나머지를 보고 이전 페이지로 처음 20건에 돌아온다', async () => {
  // given: 결제 21건. 최신 20건은 충전 완료 2,500원, 가장 오래된 1건은 기간 만료 5,000원 (서버는 최신순으로 20건씩 준다)
  const many = Array.from({ length: 21 }, (_, index) => ({
    orderId: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    orderName: index === 20 ? '크레딧 5,000' : '크레딧 2,500', amount: index === 20 ? 5000 : 2500,
    status: index === 20 ? 'EXPIRED' : 'DONE', method: index === 20 ? null : '카드',
    createdAt: new Date(Date.UTC(2026, 11, 2, 12, 0) - index * 60_000).toISOString(),
  }));
  mount(undefined, undefined, many);
  await openPaymentHistory();
  await waitFor(() => assert.equal(within(screen.getByRole('list', { name: '결제 내역' })).getAllByRole('listitem').length, 20));

  // when
  fireEvent.click(screen.getByRole('button', { name: '다음 페이지' }));

  // then: 2페이지에는 남은 1건, 이전 페이지로 돌아가면 다시 20건
  await waitFor(() => {
    const rows = within(screen.getByRole('list', { name: '결제 내역' })).getAllByRole('listitem');
    assert.equal(rows.length, 1);
    assert.ok(rows[0].textContent?.includes('기간 만료'));
  });
  fireEvent.click(screen.getByRole('button', { name: '이전 페이지' }));
  await waitFor(() => assert.equal(within(screen.getByRole('list', { name: '결제 내역' })).getAllByRole('listitem').length, 20));
});

test('결제 내역에서 내 정보로 돌아가기를 누르면 들어왔던 내 정보 화면으로 돌아간다', async () => {
  // given: 내 정보 → 결제 내역으로 들어왔다
  mount();
  await openPaymentHistory();
  await screen.findByRole('heading', { name: '크레딧 결제 내역', level: 1 });

  // when
  fireEvent.click(screen.getByRole('button', { name: '내 정보로 돌아가기' }));

  // then
  assert.ok(await screen.findByRole('heading', { name: '내 정보', level: 1 }));
});

test('상점에서 크레딧 내역을 누르면 현재 잔액과 충전·사용 내역을 변동 뒤 잔액과 함께 최신순으로 보여 준다', async () => {
  // given: 5,000 충전 뒤 로고 변경권(3,900)을 산 회원
  mount();
  fireEvent.click(screen.getByRole('navigation', { name: '주요 메뉴' }).querySelector('button')!);
  const shop = await screen.findByRole('dialog', { name: '캠퍼스 잡화점' });

  // when
  fireEvent.click(within(shop).getByRole('button', { name: '크레딧 내역' }));

  // then: 상점에는 크레딧 변동만 두고, 결제 상세(결제 내역)는 내 정보에서 본다
  await screen.findByRole('heading', { name: '크레딧 내역', level: 1 });
  assert.ok(await screen.findByText('보유 크레딧 1,100'));
  const rows = within(await screen.findByRole('list', { name: '크레딧 내역' })).getAllByRole('listitem');
  assert.equal(rows.length, 2);
  for (const text of ['학교 로고 변경권', '사용', '-3,900', '1,100']) assert.ok(rows[0].textContent?.includes(text), text);
  for (const text of ['충전', '+5,000', '5,000']) assert.ok(rows[1].textContent?.includes(text), text);
  assertAbsent(screen.queryByRole('button', { name: '결제 내역' }));
});

test('크레딧 내역이 20건을 넘으면 다음 페이지로 나머지를 보고 이전 페이지로 처음 20건에 돌아온다', async () => {
  // given: 2,500 충전 21번. 최신순이라 변동 뒤 잔액이 52,500부터 2,500씩 줄어든다
  const many = Array.from({ length: 21 }, (_, index) => ({
    creditHistoryId: 21 - index, type: 'CHARGE', amount: 2500, balanceAfter: 2500 * (21 - index), item: null,
    orderId: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    createdAt: new Date(Date.UTC(2026, 11, 3, 1, 0) - index * 60_000).toISOString(),
  }));
  mount(undefined, undefined, payments, many);
  fireEvent.click(screen.getByRole('navigation', { name: '주요 메뉴' }).querySelector('button')!);
  fireEvent.click(within(await screen.findByRole('dialog', { name: '캠퍼스 잡화점' })).getByRole('button', { name: '크레딧 내역' }));
  await waitFor(() => assert.equal(within(screen.getByRole('list', { name: '크레딧 내역' })).getAllByRole('listitem').length, 20));

  // when
  fireEvent.click(screen.getByRole('button', { name: '다음 페이지' }));

  // then: 2페이지에는 첫 충전(변동 뒤 잔액 2,500) 1건, 이전 페이지로 돌아가면 다시 20건
  await waitFor(() => {
    const rows = within(screen.getByRole('list', { name: '크레딧 내역' })).getAllByRole('listitem');
    assert.equal(rows.length, 1);
    assert.ok(rows[0].textContent?.includes('변동 뒤 잔액2,500'));
  });
  fireEvent.click(screen.getByRole('button', { name: '이전 페이지' }));
  await waitFor(() => assert.equal(within(screen.getByRole('list', { name: '크레딧 내역' })).getAllByRole('listitem').length, 20));
});

test('크레딧이 모자라 서버가 로고 구매를 거절하면 부족하다고 알리고 크레딧 충전 화면으로 보낼 수 있다', async () => {
  // given: 보유 크레딧 1,100인 회원이 학교 로고 변경권(10,000)을 산다. 서버는 조건부 차감이 0행이라 400 ITEM_NOT_ENOUGH_CREDIT로 답한다
  mount(undefined, async () => Response.json({ code: 'ITEM_NOT_ENOUGH_CREDIT', message: '아이템 구매에 필요한 크레딧이 부족합니다.', data: null }, { status: 400 }));
  fireEvent.click(screen.getByRole('navigation', { name: '주요 메뉴' }).querySelector('button')!);
  const shop = await screen.findByRole('dialog', { name: '캠퍼스 잡화점' });
  fireEvent.click(await within(shop).findByRole('button', { name: '학교 로고 변경권 구매 선택' }));
  const dialog = screen.getByRole('dialog', { name: '구매 확인 · 학교 로고 변경권' });
  fireEvent.change(within(dialog).getByLabelText('로고 이미지'), { target: { files: [new File([new Uint8Array([1])], 'school.png', { type: 'image/png' })] } });
  fireEvent.click(within(dialog).getByRole('button', { name: '10,000 크레딧으로 구매' }));

  // when: 프론트는 잔액을 미리 검사하지 않고, 서버의 거절을 받아 충전으로 안내한다 (명세 4-10)
  fireEvent.click(await within(dialog).findByRole('button', { name: '크레딧 충전' }));

  // then
  assert.ok(await screen.findByRole('heading', { name: '크레딧 충전', level: 1 }));
});
