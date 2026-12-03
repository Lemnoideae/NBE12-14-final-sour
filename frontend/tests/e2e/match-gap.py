"""Measure match-panel plaque gaps, including shadow offsets, with deterministic API fixtures.

Run: .venv/bin/python frontend/tests/e2e/match-gap.py before|after [--check]
"""
import importlib.util
import json
import os
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

spec = importlib.util.spec_from_file_location('nav', Path(__file__).with_name('bottom-nav-fixed.py'))
assert spec is not None and spec.loader is not None
nav = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nav)
stage = sys.argv[1] if len(sys.argv) > 1 else 'after'
check_gaps = '--check' in sys.argv
out = Path('.agents/agent-workflow/alliance-match-followup-261203/step-4/attempt-1/pi-shots')
out.mkdir(parents=True, exist_ok=True)

alliance = {'id': 25, 'name': '우리연합', 'status': 'ACTIVE', 'durationHours': 24, 'expiredAt': '2099-01-01T00:00:00Z', 'totalScore': 0, 'memberCount': 2}
match = {'id': 31, 'allianceAId': 25, 'allianceBId': 26, 'winnerAllianceId': 25, 'status': 'FINISHED', 'durationHours': 3,
         'requestExpiredAt': '2026-01-01T00:00:00Z', 'scheduledStartAt': None, 'startedAt': '2026-01-01T00:00:00Z',
         'endedAt': '2026-01-01T03:00:00Z', 'aScore': 100, 'bScore': 50}
row = {**match, 'opponent': {'id': 26, 'name': '상대연합'}, 'direction': 'OUTGOING', 'myScore': 100, 'opponentScore': 50, 'result': 'WIN'}
canceled_requests = []


def fixture(route):
    url = urlsplit(route.request.url)
    path = url.path.removeprefix('/api/v1')
    query = parse_qs(url.query)
    if path == '/alliances/me':
        data = alliance
    elif path == '/alliances':
        data = {'items': [alliance] if query.get('scope') == ['MEMBERSHIP_HISTORY'] else [{**alliance, 'id': 26, 'name': '상대연합'}], 'nextCursor': None}
    elif path == '/alliances/25/matches':
        if query.get('status') == ['CANCELED']:
            canceled_requests.append(path)
        data = {'items': [row] if query.get('status') == ['FINISHED'] else [], 'nextCursor': None}
    elif path == '/alliances/matches/31':
        data = match
    elif path == '/alliances/25/universities':
        data = []
    elif path == '/alliances/26':
        data = {**alliance, 'id': 26, 'name': '상대연합'}
    else:
        return nav.fixture(route)
    route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': data})


GAPS = r'''() => {
  const scope = document.querySelector('section[aria-labelledby="alliance-matches"]');
  const isVisible = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]');
  const candidates = [...scope.querySelectorAll('p,h2,h3,h4,label,input,select,button,summary,.rpg-box,section')].filter(isVisible);
  const shadowY = el => {
    const chunks = getComputedStyle(el).boxShadow.split(/,(?![^()]*\))/);
    return Math.max(0, ...chunks.filter(s => !s.includes('inset')).map(s => {
      const numbers = [...s.replace(/rgba?\([^)]*\)/g, '').matchAll(/(-?[\d.]+)px/g)].map(m => Number(m[1]));
      return numbers[1] || 0;
    }));
  };
  return [...scope.querySelectorAll('button.pixel-plaque')].filter(isVisible).map(button => {
    const r = button.getBoundingClientRect(), y = shadowY(button);
    const possible = candidates.filter(e => e !== button && !button.contains(e) && !e.contains(button)).map(e => ({e, r:e.getBoundingClientRect()}))
      .filter(({e,r:q}) => q.top >= r.bottom - 0.5 && q.right > r.left + 1 && q.left < r.right - 1 && (e.tagName === 'BUTTON' || !e.closest('button')))
      .sort((a,b) => a.r.top - b.r.top);
    const next = possible[0];
    return {button: (button.getAttribute('aria-label') || button.textContent).trim(), shadow:y,
      next: next ? (next.e.getAttribute('aria-label') || (next.e.classList.contains('rpg-box') ? '[box] ' : '') + (next.e.textContent || next.e.tagName)).trim().slice(0,100) : null,
      gap: next ? +(next.r.top - r.bottom - y).toFixed(2) : null};
  });
}'''


def capture(page, width, height, label):
    page.wait_for_timeout(250)
    page.screenshot(path=str(out / f'{stage}-{width}x{height}-{label}.png'))
    targets = {'requests-closed': '끝난 신청(취소·거절·만료)', 'requests-open': '번호를 알고 있다면 직접 조회할 수도 있어요.',
               'new': '상대연합 선택', 'new-scheduled': '예약 시작 시각 (한국 시각 KST)',
               'history': '우리연합 종료 대결 보기', 'history-selected': '상대연합 대결 #31 상세 보기'}
    if label in targets:
        target = page.get_by_role('button', name=targets[label]) if label == 'history-selected' else page.get_by_text(targets[label], exact=False).first
        target.scroll_into_view_if_needed()
        page.screenshot(path=str(out / f'{stage}-{width}x{height}-{label}-detail.png'))
    rows = page.evaluate(GAPS)
    failures = [row for row in rows if row['gap'] is not None and row['gap'] < 8]
    print(json.dumps({'size': f'{width}x{height}', 'state': label, 'gaps': rows, 'below8': failures}, ensure_ascii=False), flush=True)
    return failures


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path='/usr/bin/chromium')
    failures = []
    for width, height in [(320, 568), (360, 740), (393, 660)]:
        canceled_requests.clear()
        page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=True, reduced_motion='reduce')
        page.route('**/api/v1/**', fixture)
        page.goto(os.environ.get('MATCH_BASE_URL', 'http://127.0.0.1:3320/'), wait_until='networkidle')
        page.get_by_role('button', name='연합·대결').click()
        page.get_by_role('tablist', name='연합 메뉴').get_by_role('tab', name='대결', exact=True).click()
        menu = page.get_by_role('tablist', name='대결 메뉴')
        expect(page.get_by_text('진행 중인 대결이 없어요')).to_be_visible()
        for tab, label in [('진행·예정', 'live'), ('신청 현황', 'requests-closed'), ('새 신청', 'new'), ('이력', 'history')]:
            menu.get_by_role('tab', name=tab, exact=True).click()
            page.wait_for_timeout(400)
            failures += capture(page, width, height, label)
            if tab == '신청 현황':
                assert not canceled_requests, canceled_requests
                if stage == 'before':
                    page.get_by_text('끝난 신청(취소·거절·만료)').click()
                    page.get_by_text('번호로 찾기', exact=True).click()
                else:
                    ended = page.get_by_role('button', name='끝난 신청(취소·거절·만료)', exact=True)
                    lookup = page.get_by_role('button', name='번호로 찾기', exact=True)
                    expect(ended).to_have_attribute('aria-expanded', 'false')
                    expect(lookup).to_have_attribute('aria-expanded', 'false')
                    ended.focus()
                    page.keyboard.press('Enter')
                    expect(ended).to_have_attribute('aria-expanded', 'true')
                    expect(lookup).to_have_attribute('aria-expanded', 'false')
                    lookup.focus()
                    page.keyboard.press('Space')
                    expect(lookup).to_have_attribute('aria-expanded', 'true')
                    expect(ended).to_have_attribute('aria-expanded', 'true')
                    for button in (ended, lookup):
                        panel_id = button.get_attribute('aria-controls')
                        assert panel_id
                        assert page.locator('[id="' + panel_id + '"]').is_visible()
                    form = page.get_by_role('form', name='대결 번호로 찾기')
                    field = form.get_by_label('대결 번호로 찾기')
                    search = form.get_by_role('button', name='찾기')
                    a, b = field.bounding_box(), search.bounding_box()
                    assert a is not None and b is not None
                    assert abs(a['y'] - b['y']) <= 4 and a['x'] + a['width'] <= b['x'], (width, a, b)
                    search.click()
                    expect(field).to_have_attribute('aria-invalid', 'true')
                    assert field.get_attribute('aria-describedby') == form.get_by_role('alert').get_attribute('id')
                    field.fill('31')
                    expect(field).to_have_attribute('aria-invalid', 'false')
                    lookup.click()
                    expect(ended).to_have_attribute('aria-expanded', 'true')
                    lookup.click()
                    expect(field).to_have_value('31')
                    assert len(canceled_requests) == 1, canceled_requests
                failures += capture(page, width, height, 'requests-open')
            if tab == '새 신청':
                page.get_by_role('radio', name='시작 시각 예약').check()
                if stage != 'before':
                    scheduled = page.get_by_label('예약 시작 시각 (한국 시각 KST)')
                    describedby = scheduled.get_attribute('aria-describedby')
                    assert describedby
                    help_id = describedby.split()[0]
                    expect(page.locator('[id="' + help_id + '"]')).to_have_text('예약 시작 전에 상대가 수락해야 하며, 수락한 예약은 취소할 수 없어요.')
                failures += capture(page, width, height, 'new-scheduled')
            if tab == '이력':
                page.get_by_role('button', name='우리연합 종료 대결 보기').click()
                expect(page.get_by_role('button', name='상대연합 대결 #31 상세 보기')).to_be_visible()
                failures += capture(page, width, height, 'history-selected')
        page.close()
    browser.close()
    print(f'below8 total={len(failures)}', flush=True)
    if check_gaps and failures:
        raise AssertionError(f'{len(failures)} plaque gaps are below 8px')
