import assert from 'node:assert/strict';
import { after, afterEach, test } from 'node:test';
import React from 'react';
import { JSDOM } from 'jsdom';
import { CampusProgressBar } from '../src/components/CampusProgressBar';
import { stubMatchMedia } from './helpers/matchMedia';
import { assertAbsent } from './helpers/domAssert';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost', pretendToBeVisual: true });
for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true })) {
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
const { render, screen, fireEvent, act, cleanup } = await import('@testing-library/react');
afterEach(cleanup);
after(() => dom.window.close());

const HOVER_QUERY = '(hover: hover)';
const bar = () => screen.getByRole('progressbar', { name: '캠퍼스 단계 진행률' });
const view = (score: number) => React.createElement(CampusProgressBar, { score });
const enter = (pointerType = 'mouse') => fireEvent.pointerOver(bar(), { pointerType });
const leave = () => fireEvent.pointerOut(bar(), { pointerType: 'mouse' });

test('캠퍼스 경험치 바는 숫자를 화면에 쓰지 않고 점수 변경 시 너비와 접근성 정보를 갱신한다', () => {
  const { rerender, container } = render(view(1_500_000));
  assert.equal(container.textContent, '');
  assert.equal(bar().getAttribute('aria-valuenow'), '50');
  assert.equal(bar().getAttribute('aria-valuetext'), '다음 단계(2단계)까지 1,500,000점');
  assert.equal(screen.getByTestId('campus-progress-fill').style.width, '50%');
  rerender(view(3_000_000));
  assert.equal(bar().getAttribute('aria-valuenow'), '0');
  assert.equal(bar().getAttribute('aria-valuetext'), '다음 단계(3단계)까지 28,700,000점');
  assert.equal(screen.getByTestId('campus-progress-fill').style.width, '0%');
  rerender(view(1_500_000_000));
  assert.equal(bar().getAttribute('aria-valuenow'), '100');
  assert.equal(bar().getAttribute('aria-valuetext'), '최고 단계 달성');
  assert.equal(screen.getByTestId('campus-progress-fill').style.width, '100%');
});

test('마우스 툴팁은 500ms 후 표시되고 점수 갱신과 마우스 이탈을 반영한다', (t) => {
  stubMatchMedia(dom.window as unknown as Window, [HOVER_QUERY]);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { rerender } = render(view(1_500_000));
  enter();
  act(() => { t.mock.timers.tick(499); });
  assertAbsent(screen.queryByRole('tooltip'));
  act(() => { t.mock.timers.tick(1); });
  assert.equal(screen.getByRole('tooltip').textContent, '다음 단계(2단계)까지 1,500,000점');
  rerender(view(1_500_000_000));
  assert.equal(screen.getByRole('tooltip').textContent, '최고 단계 달성');
  leave();
  assertAbsent(screen.queryByRole('tooltip'));
});

test('툴팁 지연 중 이탈하거나 컴포넌트를 제거하면 대기 타이머가 취소된다', (t) => {
  stubMatchMedia(dom.window as unknown as Window, [HOVER_QUERY]);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { unmount } = render(view(0));
  enter();
  act(() => { t.mock.timers.tick(250); });
  leave();
  act(() => { t.mock.timers.tick(500); });
  assertAbsent(screen.queryByRole('tooltip'));
  enter();
  unmount();
  act(() => { t.mock.timers.tick(500); });
  assertAbsent(screen.queryByRole('tooltip'));
});

test('hover 미지원 환경이나 터치 입력에서는 툴팁을 표시하지 않는다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  stubMatchMedia(dom.window as unknown as Window, []);
  render(view(0));
  enter();
  act(() => { t.mock.timers.tick(500); });
  assertAbsent(screen.queryByRole('tooltip'));
  leave();
  stubMatchMedia(dom.window as unknown as Window, [HOVER_QUERY]);
  enter('touch');
  act(() => { t.mock.timers.tick(500); });
  assertAbsent(screen.queryByRole('tooltip'));
});
