import assert from 'node:assert/strict';
import { after, afterEach, test } from 'node:test';
import { registerHooks } from 'node:module';
import React from 'react';
import { JSDOM } from 'jsdom';
import { installDialogStub } from './helpers/dialogStub';
import { assertAbsent, assertSameNode } from './helpers/domAssert';

// T5 (docs/261110-1005-mockup_remaining_tasks_plan.md §8): the campus stats sign and sheet replace the panel under the campus.

const assets = registerHooks({
  load(url, context, nextLoad) {
    if (/\.(jpg|png|webp|svg)(\?.*)?$/.test(url)) {
      return { format: 'module', source: `export default ${JSON.stringify(new URL(url).pathname)};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost', pretendToBeVisual: true });
for (const [key, value] of Object.entries({
  window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement, Node: dom.window.Node,
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true,
})) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
dom.window.HTMLElement.prototype.scrollIntoView = function () {};
installDialogStub(dom.window);

const { render, screen, fireEvent, cleanup, within, act } = await import('@testing-library/react');
const { clickTestView } = await import('./helpers/mockTools');
const { default: App } = await import('../src/App');
const { MockGameProvider, useMockGame } = await import('../src/hooks/useMockGame');
const { INITIAL_GAME_STATE } = await import('../src/utils/gameModel');
const { CampusRoadmap } = await import('../src/components/CampusRoadmap');
const { ClickerSummaryBar } = await import('../src/components/ClickerSummaryBar');
let game: ReturnType<typeof useMockGame>;
function Probe() { game = useMockGame(); return null; }
function mountGame() {
  render(React.createElement(MockGameProvider, null, React.createElement(React.Fragment, null,
    React.createElement(App), React.createElement(Probe))));
  clickTestView('🎮 메인 게임 화면');
}
const statsButton = () => screen.getByRole('button', { name: /^상세 스탯 열기/ });
afterEach(cleanup);
after(() => { assets.deregister(); dom.window.close(); });

test('메인 캠퍼스 표지판 없이 모바일 요약 바에 레벨·클릭당 점수·기여도를 표시한다', () => {
  mountGame();
  assertAbsent(screen.queryByTestId('campus-stats-button'));
  const button = statsButton();
  assert.match(button.textContent ?? '', new RegExp(`Lv\\.${game.clicker.level} · 클릭당 ${game.clicker.power}점`));
  assert.match(button.textContent ?? '', new RegExp(`보유 기여도 ${game.state.contribution.toLocaleString('ko-KR')}점`));
  assert.equal(button.getAttribute('aria-label'), `상세 스탯 열기, 클리커 Lv.${game.clicker.level}, 보유 기여도 ${game.state.contribution.toLocaleString('ko-KR')}점`);
  fireEvent.click(screen.getByRole('button', { name: '캠퍼스 클릭 영역' }));
  assert.match(button.textContent ?? '', new RegExp(`보유 기여도 ${game.state.contribution.toLocaleString('ko-KR')}점`));
});

test('큰 보유 기여도는 요약 바에서 줄이고 접근성 이름에는 전체 숫자를 쓴다', () => {
  render(React.createElement(MockGameProvider, { initialState: { ...INITIAL_GAME_STATE, contribution: 1_234_567_890 }, children: React.createElement(App) }));
  clickTestView('🎮 메인 게임 화면');
  const button = statsButton();
  assert.match(button.textContent ?? '', /보유 기여도 1\.2B점/);
  assert.match(button.getAttribute('aria-label') ?? '', /1,234,567,890점$/);
});

test('T5: 스탯 버튼은 캠퍼스 점수를 올리지 않고 시트를 열며, 닫으면 버튼으로 포커스가 돌아온다', () => {
  mountGame();
  const button = statsButton();
  button.focus();
  const before = game.state;
  fireEvent.click(button);
  assert.deepEqual(game.state, before, '스탯 버튼 클릭은 캠퍼스 클릭으로 전파되지 않는다');
  const dialog = screen.getByRole('dialog', { name: '상세 스탯' });
  assert.ok(dialog.hasAttribute('open'));
  const heading = within(dialog).getByRole('heading', { name: '상세 스탯' });
  assert.equal(heading.querySelector('svg') === null, true, '목업 제목 외형은 유지');
  assert.ok(dialog.querySelector('.game-clicker-details'), '목업 클리커 박스는 유지');
  const text = dialog.textContent ?? '';
  for (const part of [`클리커 Lv.${game.clicker.level}`, `클릭당 ${game.normalPower}점`, '보유 기여도', game.state.contribution.toLocaleString('ko-KR'), '강화 비용', '활성 버프 없음', `캠퍼스 Lv.${game.campus.level}`, ...game.campus.features]) {
    assert.ok(text.includes(part), part);
  }
  fireEvent(dialog, new dom.window.Event('cancel', { bubbles: false, cancelable: true }));
  assertAbsent(screen.queryByRole('dialog', { name: '상세 스탯' }), 'Esc(cancel)로 닫힌다');
  assertSameNode(document.activeElement, button);

  fireEvent.click(button);
  fireEvent.click(within(screen.getByRole('dialog', { name: '상세 스탯' })).getByRole('button', { name: '▼ 터치하여 닫기' }));
  assertAbsent(screen.queryByRole('dialog', { name: '상세 스탯' }), '닫기 버튼으로 닫힌다');
  assertSameNode(document.activeElement, button);
});

test('상세 스탯의 성장 로드맵은 접힌 상태에서 열고 다시 닫을 수 있다', () => {
  mountGame();
  fireEvent.click(statsButton());
  const dialog = screen.getByRole('dialog', { name: '상세 스탯' });
  const campus = within(dialog).getByRole('region', { name: '캠퍼스' });
  const toggle = within(campus).getByRole('button', { name: '성장 로드맵 보기' });
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.ok(toggle.getAttribute('aria-controls'));
  assert.equal(within(campus).queryAllByRole('group', { name: /^캠퍼스 Lv\./ }).length, 0);
  fireEvent.click(toggle);
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(toggle.textContent, '성장 로드맵 접기');
  assert.equal(within(campus).getAllByRole('group', { name: /^캠퍼스 Lv\./ }).length, 10);
  within(campus).getByRole('group', { name: `캠퍼스 Lv.${game.campus.level} · 현재` });
  within(campus).getByRole('progressbar', { name: '다음 캠퍼스 레벨까지 진행률' });
  fireEvent.click(toggle);
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(within(campus).queryAllByRole('group', { name: /^캠퍼스 Lv\./ }).length, 0);
});

test('공유 로드맵은 열 단계와 현재 단계·진행률을 유지한다', () => {
  render(React.createElement(CampusRoadmap, { currentLevel: 3, currentScore: 5000 }));
  assert.equal(screen.getAllByRole('group', { name: /^캠퍼스 Lv\./ }).length, 10);
  screen.getByRole('group', { name: '캠퍼스 Lv.3 · 현재' });
  screen.getByRole('progressbar', { name: '다음 캠퍼스 레벨까지 진행률' });
});

test('요약 바는 강화 가능 상태와 로딩 상태를 표시한다', () => {
  const { rerender } = render(React.createElement(ClickerSummaryBar, { level: 2, power: 3, contribution: 100, canUpgrade: true, onClick: () => {} }));
  const button = screen.getByRole('button', { name: '상세 스탯 열기, 클리커 Lv.2, 보유 기여도 100점, 강화 가능' });
  assert.match(button.textContent ?? '', /▲/);
  rerender(React.createElement(ClickerSummaryBar, { level: null, power: 0, contribution: 0, canUpgrade: false, onClick: () => {} }));
  assert.match(screen.getByRole('button', { name: '상세 스탯 열기, 클리커 확인 중, 보유 기여도 0점' }).textContent ?? '', /클리커 확인 중/);
});

test('PC에는 표지판과 요약 바가 없고 HUD 지도는 경쟁 패널 지도 탭을 연다', () => {
  const previous = dom.window.matchMedia;
  dom.window.matchMedia = ((query: string) => ({ matches: query.includes('min-width: 64rem'), media: query,
    onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false })) as typeof window.matchMedia;
  try {
    mountGame();
    assertAbsent(screen.queryByTestId('campus-stats-button'));
    assertAbsent(screen.queryByTestId('clicker-summary-bar'));
    const panel = screen.getByRole('complementary', { name: '전국 경쟁 패널' });
    fireEvent.click(within(panel).getByRole('tab', { name: '순위' }));
    fireEvent.click(screen.getByTitle('캠퍼스 성장도 확인하기'));
    assert.equal(within(panel).getByRole('tab', { name: '지도' }).getAttribute('aria-selected'), 'true');
  } finally {
    cleanup();
    dom.window.matchMedia = previous;
  }
});

test('모바일 방명록의 지도 찾기는 바로 전국 지도로 이동한다', () => {
  mountGame();
  fireEvent.click(screen.getByRole('button', { name: '우리 학교 방명록 보기' }));
  const dialog = screen.getByRole('dialog', { name: '우리 학교 방명록' });
  fireEvent.click(within(dialog).getByRole('button', { name: '지도에서 학교 찾기 >' }));
  assertAbsent(screen.queryByRole('dialog', { name: '우리 학교 방명록' }));
  assert.equal(screen.getByTestId('map-area').getAttribute('data-region'), '전체');
});

test('T5: 시트의 “상점에서 강화하기”는 시트를 닫고 상점 탭으로 간다', () => {
  mountGame();
  fireEvent.click(statsButton());
  fireEvent.click(within(screen.getByRole('dialog', { name: '상세 스탯' })).getByRole('button', { name: '상점에서 강화하기' }));
  assertAbsent(screen.queryByRole('dialog', { name: '상세 스탯' }));
  assert.ok(document.querySelector('main[data-game-main]')?.textContent?.includes('캠퍼스 잡화점'));
});

test('T5: 채팅 1·방명록 1 비교 화면도 패널 없이 같은 스탯 버튼과 공유 기여도를 보인다 (Q2)', () => {
  mountGame();
  act(() => { game.upgrade(); });
  for (const view of ['💬 2-Phone 채팅 비교', '📜 2-Phone 우리 방명록 (Screen 1 & 2)']) {
    clickTestView(view);
    assert.doesNotMatch(document.body.textContent ?? '', /보유 기여도 \d|클리커 Lv\./, view);
    const buttons = screen.getAllByRole('button', { name: /^상세 스탯 보기/ });
    assert.ok(buttons.length > 0, view);
    for (const button of buttons) {
      assert.equal(within(button).getByTestId('campus-stats-contribution').textContent, game.state.contribution.toLocaleString('ko-KR'), view);
    }
  }
});
