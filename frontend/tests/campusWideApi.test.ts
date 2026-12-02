import assert from 'node:assert/strict';
import { after, afterEach, test } from 'node:test';
import { registerHooks } from 'node:module';
import React from 'react';
import { JSDOM } from 'jsdom';
import { installDialogStub } from './helpers/dialogStub';

const assets = registerHooks({ load(url, context, nextLoad) {
  if (/\/api\/mode\.ts$/.test(url)) return { format: 'module', source: 'export const API_MODE = "api"; export function selectByMode(impl) { return impl.api; }', shortCircuit: true };
  if (/\.(jpg|png|webp|svg)(\?.*)?$/.test(url)) return { format: 'module', source: 'export default "/asset";', shortCircuit: true };
  return nextLoad(url, context);
} });
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost', pretendToBeVisual: true });
for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  localStorage: dom.window.localStorage, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node,
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window), cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true })) {
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
dom.window.HTMLElement.prototype.scrollIntoView = function () {};
installDialogStub(dom.window);
const { render, screen, fireEvent, cleanup, waitFor } = await import('@testing-library/react');
const { default: App } = await import('../src/App');
const { ApiProvider } = await import('../src/api/ApiProvider');
const { createApiClient } = await import('../src/api/client');
const { createQueryClient } = await import('../src/api/queryClient');
const { userKeys } = await import('../src/api/users');
const { allianceKeys } = await import('../src/api/alliances');
const user = { id: 501, nickname: '검증 학생', email: 'test@example.test', role: 'USER', status: 'ACTIVE', profileImageUrl: null,
  university: { id: 8, name: '한양대학교', logoUrl: null }, department: { id: 1, name: '공학과' },
  clicker: { level: 1, clickPower: 1, nextLevelRequiredScore: 200 }, totalContribScore: 1000, totalAttackScore: 0, creditBalance: 0 };
const mine = { id: 25, name: '우리연합', status: 'IN_MATCH', durationHours: 24, expiredAt: '2099-01-01T00:00:00Z', totalScore: 0 };
const match = { id: 31, allianceAId: 25, allianceBId: 26, winnerAllianceId: null, status: 'IN_PROGRESS', durationHours: 3,
  requestExpiredAt: '2099-01-01T00:00:00Z', scheduledStartAt: null, startedAt: '2026-01-01T00:00:00Z', endedAt: '2099-01-02T00:00:00Z', aScore: 40, bScore: 25 };
const row = { ...match, opponent: { id: 26, name: '상대연합' }, direction: 'OUTGOING', myScore: null, opponentScore: null, result: null };
const ok = (data: unknown) => new Response(JSON.stringify({ code: 'SUCCESS', message: '', data }), { status: 200 });
const queryClient = createQueryClient();
queryClient.setDefaultOptions({ queries: { retry: false } });
afterEach(async () => { cleanup(); await queryClient.cancelQueries(); queryClient.clear(); dom.window.localStorage.clear(); });
after(() => { assets.deregister(); dom.window.close(); });

test('접은 캠퍼스에서 대결 점수 띠와 클릭 오류 알림이 접근 가능하다', async () => {
  const client = createApiClient({ fetch: (async (input, init) => {
    const path = new URL(String(input), 'http://localhost').pathname;
    if (path.endsWith('/clicks') && init?.method === 'POST') return new Response(JSON.stringify({ code: 'BAD_REQUEST', message: '클릭 오류' }), { status: 400 });
    if (path.endsWith('/users/me')) return ok(user);
    if (path.endsWith('/alliances/me')) return ok(mine);
    if (path.endsWith('/alliances/25/matches')) return ok({ items: [row], nextCursor: null });
    if (path.endsWith('/alliances/matches/31')) return ok(match);
    if (path.endsWith('/alliances/25/universities')) return ok([]);
    return ok(null);
  }) as typeof fetch });
  client.session.signIn('test');
  queryClient.setQueryData(userKeys.me, user);
  queryClient.setQueryData(allianceKeys.mine(501), mine);
  render(React.createElement(ApiProvider, { client, queryClient, children: React.createElement(App) }));
  const band = await screen.findByTestId('match-score-band');
  await screen.findByRole('button', { name: '넓게 보기' });
  fireEvent.click(screen.getByRole('button', { name: '넓게 보기' }));
  assert.ok(!band.closest('[inert]'));
  await waitFor(() => assert.ok(!screen.queryByRole('alert')), { timeout: 5000 });
  fireEvent.click(screen.getByRole('button', { name: '캠퍼스 클릭 영역' }));
  const alert = await screen.findByRole('alert', {}, { timeout: 5000 });
  assert.ok(!alert.closest('[inert]'));
  assert.match(alert.textContent ?? '', /클릭 오류/);
});
