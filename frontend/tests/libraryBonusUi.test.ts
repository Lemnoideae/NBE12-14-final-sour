import assert from 'node:assert/strict';
import { after, afterEach, test } from 'node:test';
import React from 'react';
import { JSDOM } from 'jsdom';
import { createClickLocation, type LocationFix } from '../src/utils/clickLocation';
import type { LibraryClickControl } from '../src/hooks/useCampusClicks';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost', pretendToBeVisual: true });
for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true })) {
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
const { render, screen, fireEvent, cleanup, act } = await import('@testing-library/react');
const { LibraryBonusControl } = await import('../src/components/LibraryBonusControl');
afterEach(cleanup);
after(() => dom.window.close());

test('접힌 안내에는 최근 서버 판정과 최종 배율이 나타난다', () => {
  const control: LibraryClickControl = { location: { status: 'ready', accuracy: 20, enabled: true, epoch: 0 }, enabled: true,
    setEnabled: () => {}, setActive: () => {}, proximity: 'near', display: { kind: 'confirmed', multiplier: 1.2 },
    lastResult: { libraryBonus: true, multiplier: 1.2 } };
  const ui = render(React.createElement(LibraryBonusControl, { control }));
  assert.equal(document.querySelector('details')?.open, false);
  fireEvent.click(screen.getByText('자세히'));
  assert.match(screen.getByTestId('library-bonus-result').textContent ?? '', /보너스 적용 · 최종 배율 1.2배/);
  ui.rerender(React.createElement(LibraryBonusControl, { control: { ...control, lastResult: { libraryBonus: false, multiplier: 1 } } }));
  assert.match(screen.getByTestId('library-bonus-result').textContent ?? '', /보너스 미적용/);
});

test('내 정보 설정은 스위치 상태와 위치 오류·개인정보 안내를 표시한다', () => {
  const watches: Array<{ ok: (fix: LocationFix) => void; fail: (error: { code: number }) => void }> = [];
  const location = createClickLocation({ isSecure: () => true, now: () => 1000,
    geolocation: () => ({ watchPosition(ok, fail) { watches.push({ ok, fail }); return watches.length; }, clearWatch() {} }),
  });
  function Probe() {
    const state = React.useSyncExternalStore(location.subscribe, location.getSnapshot, location.getSnapshot);
    return React.createElement(LibraryBonusControl, { control: { location: state, enabled: state.enabled, setEnabled: location.setEnabled, setActive: location.setActive, lastResult: null, proximity: 'unknown', display: null } });
  }
  render(React.createElement(Probe));
  const toggle = screen.getByRole('switch', { name: '도서관 보너스 사용' });
  assert.equal(toggle.getAttribute('aria-checked'), 'false');
  assert.match(screen.getByRole('status').textContent ?? '', /꺼짐/);
  fireEvent.click(toggle); assert.equal(toggle.getAttribute('aria-checked'), 'true');
  assert.match(screen.getByRole('status').textContent ?? '', /캠퍼스 화면/);
  assert.equal(watches.length, 0);
  act(() => location.setActive(true)); assert.equal(watches.length, 1);
  act(() => watches[0].ok({ timestamp: 1000, coords: { latitude: 37.5, longitude: 127, accuracy: 101 } }));
  assert.match(screen.getByRole('status').textContent ?? '', /100m보다 커서/);
  act(() => watches[0].fail({ code: 1 })); assert.match(screen.getByRole('status').textContent ?? '', /권한이 거부/);
  fireEvent.click(screen.getByText('자세히'));
  screen.getByText(/실제 위경도를 클릭 요청에 보내며/);
  screen.getByText(/재시도에도 같은 좌표/);
  assert.doesNotMatch(document.body.textContent ?? '', /37\.5|127/);
  fireEvent.click(toggle); assert.equal(toggle.getAttribute('aria-checked'), 'false');
  assert.equal(location.getCoordinates(), undefined);
  act(() => location.clear());
});
