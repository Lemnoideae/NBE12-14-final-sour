import assert from 'node:assert/strict';
import { after, afterEach, test } from 'node:test';
import { registerHooks } from 'node:module';
import React from 'react';
import { JSDOM } from 'jsdom';
import { assertAbsent } from './helpers/domAssert';
import { installDialogStub } from './helpers/dialogStub';

const assets = registerHooks({
  load(url, context, nextLoad) {
    if (/\.(jpg|png|webp|svg)(\?.*)?$/.test(url)) {
      return { format: 'module', source: 'export default "/asset";', shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost', pretendToBeVisual: true });
for (const [key, value] of Object.entries({
  window: dom.window,
  document: dom.window.document,
  navigator: dom.window.navigator,
  localStorage: dom.window.localStorage,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
  IS_REACT_ACT_ENVIRONMENT: true,
})) {
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
dom.window.HTMLElement.prototype.scrollIntoView = function () {};
installDialogStub(dom.window);

const { render, renderHook, screen, fireEvent, cleanup, act } = await import('@testing-library/react');
const { computeGaugeState, interpolateGaugeColor, useClickRateGauge } = await import('../src/hooks/useClickRateGauge');
const { ClickRateGauge } = await import('../src/components/ClickRateGauge');
const { CampusView } = await import('../src/components/CampusView');
const { VisitingScreen1Phone } = await import('../src/components/VisitingScreen1Phone');
const { MockGameProvider } = await import('../src/hooks/useMockGame');
const { SharedImageProvider } = await import('../src/hooks/useSharedImages');
const { SCHOOL_ID } = await import('../src/data/schoolIds');

afterEach(() => {
  cleanup();
  dom.window.localStorage.clear();
});

after(() => {
  assets.deregister();
  dom.window.close();
});

test('computeGaugeState는 0·6·12+ CPS와 색상 보간 및 클램프를 정확히 계산한다', () => {
  const zero = computeGaugeState(0);
  assert.equal(zero.fillRatio, 0);
  assert.equal(zero.color, '#22c55e');
  assert.equal(zero.label, '0');
  assert.equal(zero.active, false);

  const quarter = computeGaugeState(3);
  assert.equal(quarter.fillRatio, 0.25);
  assert.equal(quarter.color, '#8ec93a');
  assert.equal(quarter.label, '3');
  assert.equal(quarter.active, true);

  const mid = computeGaugeState(6);
  assert.equal(mid.fillRatio, 0.5);
  assert.equal(mid.color, '#facc15');
  assert.equal(mid.label, '6');
  assert.equal(mid.active, true);

  const threeQuarter = computeGaugeState(9);
  assert.equal(threeQuarter.fillRatio, 0.75);
  assert.equal(threeQuarter.color, '#f5882d');
  assert.equal(threeQuarter.label, '9');

  const full = computeGaugeState(12);
  assert.equal(full.fillRatio, 1);
  assert.equal(full.color, '#ef4444');
  assert.equal(full.label, '12');

  const over = computeGaugeState(15.4);
  assert.equal(over.fillRatio, 1);
  assert.equal(over.color, '#ef4444');
  assert.equal(over.label, '12+');

  assert.equal(computeGaugeState(-3).fillRatio, 0);
  assert.equal(computeGaugeState(Number.NaN).color, '#22c55e');
  assert.equal(interpolateGaugeColor(2), '#ef4444');
  assert.equal(interpolateGaugeColor(-1), '#22c55e');
});

test('useClickRateGauge는 슬라이딩 윈도우 상승 후 유휴 시 0으로 감쇠하고 타이머를 정지한다', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  const clear = t.mock.method(globalThis, 'clearInterval');
  const { result, unmount } = renderHook(() => useClickRateGauge());

  assert.equal(result.current.displayCps, 0);
  assert.equal(result.current.active, false);

  act(() => {
    for (let i = 0; i < 12; i += 1) {
      result.current.recordClick();
    }
  });
  assert.ok(result.current.displayCps > 0 && result.current.displayCps < 1, `expected only initial step (~0.30), got ${result.current.displayCps}`);
  assert.equal(result.current.active, true);

  act(() => {
    t.mock.timers.tick(50);
  });
  assert.ok(result.current.displayCps > 2, `expected EMA rise after 50ms tick, got ${result.current.displayCps}`);

  act(() => {
    t.mock.timers.tick(500);
  });
  assert.ok(result.current.displayCps > 10, `expected near 12, got ${result.current.displayCps}`);
  assert.ok(result.current.fillRatio > 0.8);

  const clearsBeforeIdle = clear.mock.callCount();
  act(() => {
    t.mock.timers.tick(2500);
  });
  assert.equal(result.current.displayCps, 0);
  assert.equal(result.current.active, false);
  assert.equal(result.current.label, '0');
  assert.ok(clear.mock.callCount() > clearsBeforeIdle);

  act(() => {
    result.current.recordClick();
  });
  const clearsBeforeUnmount = clear.mock.callCount();
  unmount();
  assert.ok(clear.mock.callCount() > clearsBeforeUnmount);
});

test('ClickRateGauge는 숫자 박스(.font-press-start)와 세로 게이지 스타일을 렌더링한다', () => {
  render(React.createElement(ClickRateGauge, { gauge: computeGaugeState(6) }));
  const root = screen.getByTestId('campus-cps-gauge');
  assert.equal(root.getAttribute('aria-hidden'), 'true');
  const value = screen.getByTestId('campus-cps-value');
  assert.equal(value.textContent, '6');
  assert.ok(value.classList.contains('font-press-start'));
  const fill = screen.getByTestId('campus-cps-fill');
  assert.equal(parseFloat(fill.style.height), 50);
  assert.equal(fill.style.backgroundColor, 'rgb(250, 204, 21)');
});

test('CampusView는 수락된 클릭에만 CPS 게이지를 올리고 거절 클릭에는 올리지 않는다', () => {
  const accepted = render(
    React.createElement(
      MockGameProvider,
      null,
      React.createElement(CampusView, {
        onTap: () => 1,
        clickPower: 2,
        basePower: 1,
        activeStudents: 5,
      }),
    ),
  );
  assert.equal(screen.getByTestId('campus-cps-value').textContent, '0');
  fireEvent.click(screen.getByRole('button', { name: '캠퍼스 클릭 영역' }));
  assert.ok(parseFloat(screen.getByTestId('campus-cps-fill').style.height) > 0);
  accepted.unmount();

  render(
    React.createElement(
      MockGameProvider,
      null,
      React.createElement(CampusView, {
        onTap: () => null,
        clickPower: 2,
        basePower: 1,
        activeStudents: 5,
      }),
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: '캠퍼스 클릭 영역' }));
  assert.equal(screen.getByTestId('campus-cps-value').textContent, '0');
  assert.equal(parseFloat(screen.getByTestId('campus-cps-fill').style.height), 0);
});

test('VisitingScreen1Phone은 공격·지원 모드에서만 CPS 게이지를 표시하고 관전 모드에서는 숨긴다', () => {
  const spectator = render(
    React.createElement(
      MockGameProvider,
      null,
      React.createElement(VisitingScreen1Phone, {
        schoolId: SCHOOL_ID.pusan,
      }),
    ),
  );
  assertAbsent(screen.queryByTestId('campus-cps-gauge'));
  spectator.unmount();

  const attackView = render(
    React.createElement(
      SharedImageProvider,
      null,
      React.createElement(
        MockGameProvider,
        null,
        React.createElement(VisitingScreen1Phone, {
          schoolId: SCHOOL_ID.pusan,
          attacks: {
            ready: true,
            myUniversityId: SCHOOL_ID.hanyang,
            pendingTargetId: null,
            pendingKind: null,
            pendingClicks: 0,
            blocked: false,
            tap: () => ({ isCrit: false, points: 3 }),
            result: null,
            notice: null,
            retryLimited: null,
            botCheck: null,
          },
        }),
      ),
    ),
  );
  assert.ok(screen.getByTestId('campus-cps-gauge'));
  fireEvent.click(screen.getByRole('button', { name: '부산대학교 캠퍼스 공격' }));
  assert.ok(parseFloat(screen.getByTestId('campus-cps-fill').style.height) > 0);
  attackView.unmount();
});
