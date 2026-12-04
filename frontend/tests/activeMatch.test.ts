import assert from 'node:assert/strict';
import { after, afterEach, test, type TestContext } from 'node:test';
import { registerHooks } from 'node:module';
import React from 'react';
import { JSDOM } from 'jsdom';
import { assertAbsent, assertSameNode } from './helpers/domAssert';

const assets = registerHooks({ load(url, context, nextLoad) {
  if (/\/api\/mode\.ts$/.test(url)) return { format: 'module', source: 'export const API_MODE = "api"; export function selectByMode(impl) { return impl.api; }', shortCircuit: true };
  if (/\.(jpg|png|webp|svg)(\?.*)?$/.test(url)) return { format: 'module', source: 'export default "/asset";', shortCircuit: true };
  return nextLoad(url, context);
} });
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost', pretendToBeVisual: true });
for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true })) {
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
const { render, screen, waitFor, cleanup, act, fireEvent, within } = await import('@testing-library/react');
const { timeoutManager } = await import('@tanstack/react-query');
const { ApiProvider } = await import('../src/api/ApiProvider');
const { createApiClient } = await import('../src/api/client');
const { createQueryClient } = await import('../src/api/queryClient');
const { CampusMatchScoreBand, MatchScoreBand, useMinuteClock } = await import('../src/components/MatchScoreBand');
const { useActiveMatch } = await import('../src/hooks/useActiveMatch');
const { GameAllianceFlow } = await import('../src/components/GameAllianceFlow');
const { GameCompetitionPanel } = await import('../src/components/GameCompetitionPanel');
const { INITIAL_MAP_CONTEXT } = await import('../src/components/MapScreenPhone');
const { userKeys } = await import('../src/api/users');
const { allianceKeys, useAllianceMatch } = await import('../src/api/alliances');
const { matchScores, matchScoreView } = await import('../src/utils/matchScoreView');
const clients: Array<ReturnType<typeof createQueryClient>> = [];
afterEach(async () => {
  cleanup();
  for (const client of clients.splice(0)) {
    await client.cancelQueries();
    await new Promise((resolve) => setTimeout(resolve, 0));
    client.clear();
  }
});
after(() => { assets.deregister(); dom.window.close(); });

const mine = { id: 25, name: '우리연합', status: 'IN_MATCH', durationHours: 24, expiredAt: '2099-01-01T00:00:00Z', totalScore: 0 };
const match = { id: 31, allianceAId: 25, allianceBId: 26, winnerAllianceId: null, status: 'IN_PROGRESS' as const, durationHours: 3,
  requestExpiredAt: '2099-01-01T00:00:00Z', scheduledStartAt: null, startedAt: '2026-01-01T00:00:00Z', endedAt: '2099-01-02T00:00:00Z', aScore: 40, bScore: 25, contributions: [] };
const row = { ...match, opponent: { id: 26, name: '상대연합' }, direction: 'OUTGOING', myScore: null, opponentScore: null, result: null };
const ok = (data: unknown) => new Response(JSON.stringify({ code: 'SUCCESS', message: '', data }), { status: 200 });
function mount({ membership = mine as typeof mine | null, rows = [row] as readonly typeof row[], detail = match, listError = false, detailError = false, visible = true } = {}) {
  const calls: string[] = [];
  const client = createApiClient({ fetch: (async (input) => {
    const url = new URL(String(input), 'http://localhost');
    calls.push(url.pathname + url.search);
    if (url.pathname.endsWith('/alliances/me')) return ok(membership);
    if (url.pathname.endsWith('/alliances/25/matches')) return listError ? new Response('', { status: 500 }) : ok({ items: rows, nextCursor: null });
    if (url.pathname.endsWith('/alliances/matches/31')) return detailError ? new Response('', { status: 500 }) : ok(detail);
    throw new Error(`Unexpected ${url}`);
  }) as typeof fetch });
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  clients.push(queryClient);
  function Probe({ shown }: { shown: boolean }) {
    const score = useActiveMatch(5, shown);
    return React.createElement('output', { 'data-testid': 'score' }, score ? JSON.stringify(score) : 'none');
  }
  const tree = (shown: boolean) => React.createElement(ApiProvider, { client, queryClient, children: React.createElement(Probe, { shown }) });
  const view = render(tree(visible));
  return { calls, setVisible: (shown: boolean) => view.rerender(tree(shown)) };
}

for (const [name, options] of [
  ['연합 없음', { membership: null }], ['대결 아님', { membership: { ...mine, status: 'ACTIVE' } }],
  ['진행 대결 없음', { rows: [] }], ['목록 오류', { listError: true }], ['상세 오류', { detailError: true }],
] as const) {
  test(`조회: ${name}이면 띠 데이터 없음`, async () => {
    const f = mount(options);
    await waitFor(() => assert.ok(f.calls.length > 0));
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    assert.equal(screen.getByTestId('score').textContent, 'none');
  });
}

test('조회: A와 B의 점수 순서를 각각 우리 기준으로 바꾼다', async () => {
  mount();
  await waitFor(() => assert.match(screen.getByTestId('score').textContent ?? '', /"myScore":40,"opponentScore":25/));
  cleanup();
  mount({ detail: { ...match, allianceAId: 26, allianceBId: 25 } });
  await waitFor(() => assert.match(screen.getByTestId('score').textContent ?? '', /"myScore":25,"opponentScore":40/));
});

test('비로그인에서는 조회하지 않고 띠도 없다', async () => {
  let calls = 0;
  const client = createApiClient({ fetch: (async () => { calls++; return ok(null); }) as typeof fetch });
  const queryClient = createQueryClient(); clients.push(queryClient);
  render(React.createElement(ApiProvider, { client, queryClient, children: React.createElement(CampusMatchScoreBand, { onOpen() {} }) }));
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
  assert.equal(calls, 0);
  assertAbsent(screen.queryByTestId('match-score-band'));
});

test('대결 상태와 오류에 따른 조회 간격과 목록 갱신 횟수', async (t: TestContext) => {
  let next = 0;
  const intervals = new Map<number, { callback: () => void; delay: number }>();
  t.mock.method(timeoutManager, 'setInterval', (callback: () => void, delay: number) => {
    const id = ++next; intervals.set(id, { callback, delay }); return id;
  });
  t.mock.method(timeoutManager, 'clearInterval', (id: number | undefined) => { if (id !== undefined) intervals.delete(id); });
  let current: typeof match.status | 'REQUESTED' | 'SCHEDULED' | 'FINISHED' | 'CANCELED' = 'IN_PROGRESS';
  let fail = false;
  let calls = 0;
  const api = createApiClient({ fetch: (async () => {
    calls++;
    return fail ? new Response('', { status: 500 }) : ok({ ...match, status: current });
  }) as typeof fetch });
  const queryClient = createQueryClient(); clients.push(queryClient);
  queryClient.setDefaultOptions({ queries: { retry: false } });
  let invalidations = 0;
  const original = queryClient.invalidateQueries.bind(queryClient);
  t.mock.method(queryClient, 'invalidateQueries', (...args: Parameters<typeof original>) => { invalidations++; return original(...args); });
  function Probe({ visible }: { visible: boolean }) {
    const query = useAllianceMatch(5, 31, visible);
    return React.createElement('output', { 'data-testid': 'poll-state' }, query.isError ? 'error' : query.data?.status ?? 'loading');
  }
  const tree = (visible: boolean) => React.createElement(ApiProvider, { client: api, queryClient, children: React.createElement(Probe, { visible }) });
  const view = render(tree(true));
  await waitFor(() => assert.equal(screen.getByTestId('poll-state').textContent, 'IN_PROGRESS'));
  await waitFor(() => assert.ok([...intervals.values()].some((entry) => entry.delay === 1000)));
  const invalidationsAtStart = invalidations;
  const tick = async (delay: number) => {
    const before = calls;
    await act(async () => { for (const entry of [...intervals.values()]) if (entry.delay === delay) entry.callback(); });
    await waitFor(() => assert.ok(calls > before));
  };
  await tick(1000);
  await tick(1000);
  assert.equal(invalidations, invalidationsAtStart);
  for (const status of ['REQUESTED', 'SCHEDULED'] as const) {
    current = status;
    await tick(status === 'REQUESTED' ? 1000 : 15000);
    await waitFor(() => assert.equal(screen.getByTestId('poll-state').textContent, status));
    await waitFor(() => assert.ok([...intervals.values()].some((entry) => entry.delay === 15000)));
  }
  fail = true;
  await tick(15000);
  await waitFor(() => assert.equal(screen.getByTestId('poll-state').textContent, 'error'));
  await waitFor(() => assert.ok([...intervals.values()].some((entry) => entry.delay === 15000)));
  fail = false; current = 'IN_PROGRESS';
  await tick(15000);
  await waitFor(() => assert.equal(screen.getByTestId('poll-state').textContent, 'IN_PROGRESS'));
  for (const status of ['FINISHED', 'CANCELED'] as const) {
    current = status;
    await act(async () => { await queryClient.refetchQueries({ queryKey: allianceKeys.match(5, 31) }); });
    await waitFor(() => assert.equal(screen.getByTestId('poll-state').textContent, status));
    await waitFor(() => assert.equal(intervals.size, 0));
  }
  current = 'IN_PROGRESS';
  await act(async () => { await queryClient.refetchQueries({ queryKey: allianceKeys.match(5, 31) }); });
  await waitFor(() => assert.ok(intervals.size > 0));
  view.rerender(tree(false));
  await waitFor(() => assert.equal(intervals.size, 0));
});

test('숨긴 캠퍼스는 반복 조회를 중지한다', async (t: TestContext) => {
  let next = 0;
  const intervals = new Map<number, () => void>();
  t.mock.method(timeoutManager, 'setInterval', (callback: () => void) => { const id = ++next; intervals.set(id, callback); return id; });
  t.mock.method(timeoutManager, 'clearInterval', (id: number | undefined) => { if (id !== undefined) intervals.delete(id); });
  const f = mount();
  await waitFor(() => assert.match(screen.getByTestId('score').textContent ?? '', /myScore/));
  f.setVisible(false);
  await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
  const before = f.calls.length;
  await act(async () => { for (const callback of [...intervals.values()]) callback(); await new Promise((resolve) => setTimeout(resolve, 20)); });
  assert.equal(f.calls.length, before);
  assert.equal(screen.getByTestId('score').textContent, 'none');
});

for (const wide of [false, true]) {
  test(`점수 띠 클릭 후 ${wide ? '넓은 경쟁 패널' : '좁은 연합 화면'} 대결 제목에 포커스`, async () => {
    const client = createApiClient({ fetch: (async (input) => {
      const path = new URL(String(input), 'http://localhost').pathname;
      if (path.endsWith('/alliances/me')) return ok(mine);
      if (path.endsWith('/universities')) return ok([]);
      if (path.endsWith('/alliances') || path.endsWith('/matches')) return ok({ items: [], nextCursor: null });
      throw new Error(`Unexpected ${path}`);
    }) as typeof fetch });
    client.session.signIn('test');
    const queryClient = createQueryClient(); clients.push(queryClient);
    queryClient.setDefaultOptions({ queries: { retry: false } });
    queryClient.setQueryData(userKeys.me, { id: 5, university: { id: 8, name: '우리 학교' } });
    queryClient.setQueryData(allianceKeys.mine(5), mine);
    function Flow() {
      const [opened, setOpened] = React.useState(false);
      const [entry, setEntry] = React.useState(false);
      const navigation = entry ? { entry: 'matches' as const, onArrive: () => setEntry(false) } : undefined;
      if (!opened) return React.createElement(MatchScoreBand, { score: { mine: '우리연합', opponent: '상대연합', myScore: 40, opponentScore: 25, endedAt: match.endedAt, match, allianceId: 25 }, onOpen: () => { setOpened(true); setEntry(true); } });
      if (!wide) return React.createElement(GameAllianceFlow, { screen: 'current_alliance', onScreenChange() {}, onBack() {}, onGoToLogin() {}, navigation });
      return React.createElement(GameCompetitionPanel, { tab: 'alliance', onTabChange() {}, mapContext: INITIAL_MAP_CONTEXT,
        onMapContextChange() {}, onVisit() {}, schoolScore: 0, onGoToLogin() {}, allianceNavigation: navigation });
    }
    render(React.createElement(ApiProvider, { client, queryClient, children: React.createElement(Flow) }));
    fireEvent.click(screen.getByRole('button', { name: /우리 우리연합/ }));
    const heading = await screen.findByRole('heading', { name: '연합 대결', level: 2 });
    await waitFor(() => assertSameNode(document.activeElement, heading));
    const tabs = screen.getByRole('tablist', { name: '연합 메뉴' });
    assert.equal(within(tabs).getByRole('tab', { name: '대결' }).getAttribute('aria-selected'), 'true');
    assert.equal(heading.id, 'alliance-matches');
    if (wide) assert.equal(within(screen.getByRole('tablist', { name: '전국 경쟁 메뉴' })).getByRole('tab', { name: '연합 대결' }).getAttribute('aria-selected'), 'true');
  });
}

test('점수 표시 규칙: A·B·비당사자·0:0·종료·시각 없음', () => {
  const now = Date.parse('2030-01-01T00:00:00Z');
  const data = { ...match, endedAt: '2030-01-01T02:00:00Z' };
  assert.deepEqual(matchScoreView(data, 25, now), { myScore: 40, opponentScore: 25, ratio: 40 / 65 * 100, myPercent: 62, opponentPercent: 38, status: '남은 시간 2시간 0분', urgent: false });
  assert.deepEqual(matchScoreView(data, 26, now), { myScore: 25, opponentScore: 40, ratio: 25 / 65 * 100, myPercent: 38, opponentPercent: 62, status: '남은 시간 2시간 0분', urgent: false });
  assert.equal(matchScoreView(data, 99, now), null);
  assert.equal(matchScoreView({ ...data, aScore: 0, bScore: 0 }, 25, now)?.myPercent, 50);
  assert.equal(matchScoreView({ ...data, aScore: 0, bScore: 10 }, 25, now)?.opponentPercent, 100);
  assert.equal(matchScoreView(data, 25, Date.parse('2030-01-01T01:50:00Z'))?.urgent, false);
  assert.equal(matchScoreView(data, 25, Date.parse('2030-01-01T01:50:01Z'))?.urgent, true);
  assert.equal(matchScoreView(data, 25, now + 3 * 3600_000)?.urgent, false);
  assert.equal(matchScoreView({ ...data, endedAt: null }, 25, now)?.urgent, false);
  assert.equal(matchScoreView(data, 25, now + 3 * 3600_000)?.status, '정산 대기 중');
  assert.equal(matchScoreView({ ...data, endedAt: null }, 25, now)?.status, '종료 시각 확인 중');
});

test('점수 계산은 현재 시각 없이 우리 기준 점수와 비율만 돌려준다', () => {
  assert.deepEqual(matchScores(match, 25), { myScore: 40, opponentScore: 25, ratio: 40 / 65 * 100 });
  assert.deepEqual(matchScores(match, 26), { myScore: 25, opponentScore: 40, ratio: 25 / 65 * 100 });
  assert.equal(matchScores(match, 99), null);
});

test('띠 시계: 숨겼다가 다시 보이면 1분을 기다리지 않고 현재 시각으로 맞춘다', (t: TestContext) => {
  let clock = Date.parse('2030-01-01T00:00:00Z');
  t.mock.method(Date, 'now', () => clock);
  function Probe({ shown }: { shown: boolean }) {
    return React.createElement('output', { 'data-testid': 'clock' }, String(useMinuteClock(shown)));
  }
  const view = render(React.createElement(Probe, { shown: true }));
  assert.equal(screen.getByTestId('clock').textContent, String(clock));
  view.rerender(React.createElement(Probe, { shown: false }));
  clock += 5 * 60_000;
  view.rerender(React.createElement(Probe, { shown: true }));
  assert.equal(screen.getByTestId('clock').textContent, String(clock));
});

test('띠: 이름, 점수, 시간, 우열 막대와 접근 가능한 버튼', () => {
  let opened = 0;
  const score = { mine: '우리연합', opponent: '상대연합', myScore: 0, opponentScore: 0, endedAt: '2030-01-01T02:00:00Z',
    match: { ...match, aScore: 0, bScore: 0, endedAt: '2030-01-01T02:00:00Z' }, allianceId: 25 };
  const now = Date.parse('2030-01-01T00:00:00Z');
  const view = render(React.createElement(MatchScoreBand, { score, now, onOpen: () => { opened++; } }));
  const button = screen.getByRole('button', { name: /우리 우리연합 0점 50%, 상대 상대연합 0점 50%, 남은 시간 2시간 0분/ });
  assert.equal(screen.getByTestId('match-score-ratio').style.width, '50%');
  assert.equal(button.hasAttribute('title'), false);
  assert.doesNotMatch(button.textContent ?? '', /1분 늦게/);
  assert.match(screen.getByTestId('score-status').className, /text-\[#261608\]/);
  fireEvent.click(button);
  assert.equal(opened, 1);
  view.rerender(React.createElement(MatchScoreBand, { score: { ...score, myScore: 75, opponentScore: 25, match: { ...score.match, aScore: 75, bScore: 25 } }, now, onOpen() {} }));
  assert.equal(screen.getByTestId('match-score-ratio').style.width, '75%');
  assert.equal(screen.getByTestId('match-score-mine').textContent, '75');
  assert.equal(screen.getByTestId('match-score-opponent').textContent, '25');
  view.rerender(React.createElement(MatchScoreBand, { score, now: Date.parse('2030-01-01T01:51:00Z'), onOpen() {} }));
  assert.match(screen.getByTestId('score-status').className, /text-\[#b91c1c\]/);
  view.rerender(React.createElement(MatchScoreBand, { score: { ...score, myScore: 25, opponentScore: 75, match: { ...score.match, aScore: 25, bScore: 75 } }, now: now + 3 * 3600_000, onOpen() {} }));
  assert.equal(screen.getByTestId('match-score-ratio').style.width, '25%');
  assert.match(button.textContent ?? '', /정산 대기 중/);
});
