"""Chromium regression for the API-mode match board against fixed responses."""
import importlib.util
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

spec = importlib.util.spec_from_file_location('nav', Path(__file__).with_name('bottom-nav-fixed.py'))
assert spec and spec.loader
nav = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nav)
out = Path('.agents/agent-workflow/alliance-match-followup-261203/step-2/attempt-2/pi-shots')
out.mkdir(parents=True, exist_ok=True)


def run(browser, width, height, mode):
    page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=width < 1024, reduced_motion='reduce')
    end = (datetime.now(UTC) + timedelta(hours=3)).isoformat()
    start = (datetime.now(UTC) + timedelta(hours=1)).isoformat()
    alliance = {'id': 25, 'name': '우리연합', 'status': 'IN_MATCH', 'durationHours': 24, 'expiredAt': '2099-01-01T00:00:00Z', 'totalScore': 0}
    status = {'active': 'IN_PROGRESS', 'scheduled': 'SCHEDULED', 'incoming': 'REQUESTED'}.get(mode)
    match = {'id': 31, 'allianceAId': 26 if mode == 'incoming' else 25, 'allianceBId': 25 if mode == 'incoming' else 26,
             'winnerAllianceId': None, 'status': status, 'durationHours': 3, 'requestExpiredAt': '2099-01-01T00:00:00Z',
             'scheduledStartAt': start, 'startedAt': '2026-01-01T00:00:00Z', 'endedAt': end, 'aScore': 12340, 'bScore': 9870}
    item = {**match, 'opponent': {'id': 26, 'name': '상대연합'}, 'direction': 'INCOMING', 'myScore': None, 'opponentScore': None, 'result': None}

    def fixture(route):
        url = urlsplit(route.request.url)
        path = url.path.removeprefix('/api/v1')
        query = parse_qs(url.query)
        if path == '/alliances/me':
            data = None if mode == 'unjoined' else alliance
        elif path == '/alliances/25/matches':
            selected = status and query.get('status') == [status] and (status != 'REQUESTED' or query.get('direction') == ['INCOMING'])
            data = {'items': [item] if selected else [], 'nextCursor': None}
        elif path == '/alliances/matches/31':
            data = match
        elif path == '/alliances/25/universities':
            data = []
        elif path == '/alliances':
            data = {'items': [], 'nextCursor': None}
        else:
            return nav.fixture(route)
        route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': data})

    try:
        page.route('**/api/v1/**', fixture)
        page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
        if width >= 1024:
            page.get_by_role('complementary', name='전국 경쟁 패널').get_by_role('tab', name='연합 대결').click()
        else:
            page.get_by_role('button', name='연합·대결').click()
        page.get_by_role('tablist', name='연합 메뉴').get_by_role('tab', name='대결', exact=True).click()
        if mode == 'unjoined':
            expect(page.get_by_text('이전 연합 대결 이력')).to_be_visible()
            expect(page.get_by_role('tablist', name='대결 메뉴')).to_have_count(0)
            page.screenshot(path=str(out / f'{width}-{mode}.png'))
            print(json.dumps({'width': width, 'mode': mode, 'unjoined': True}), flush=True)
            return
        board = page.get_by_role('region', name='대결 현황')
        menu = page.get_by_role('tablist', name='대결 메뉴')
        expected = {'active': '남은 시간', 'scheduled': '대결 시작까지', 'incoming': '수락 대기 1건', 'empty': '진행 중인 대결이 없어요'}[mode]
        expect(board).to_contain_text(expected)
        geometry = page.evaluate('''() => { const board=document.querySelector('[aria-label="대결 현황"]').getBoundingClientRect();
          const menu=document.querySelector('[role=tablist][aria-label="대결 메뉴"]'); const r=menu.getBoundingClientRect();
          const scroll=[...document.querySelectorAll('*')].filter(e=>/(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight>e.clientHeight);
          return {boardTop:board.top,boardBottom:board.bottom,menuTop:r.top,menuBottom:r.bottom,scrollWidth:menu.scrollWidth,clientWidth:menu.clientWidth,
          scroll:scroll.map(e=>({top:e.scrollTop,bottom:e.getBoundingClientRect().bottom}))}; }''')
        assert geometry['scrollWidth'] <= geometry['clientWidth'], geometry
        assert geometry['menuBottom'] <= height and all(s['top'] == 0 for s in geometry['scroll']), geometry
        page.screenshot(path=str(out / f'board-{width}-{mode}.png'))
        name_widths = None
        if mode == 'active':
            assert '1분 늦게' not in board.inner_text()
            elements = [board.get_by_test_id(name) for name in ['score-name-mine', 'score-percent-mine', 'match-score-mine', 'score-bar', 'match-score-opponent', 'score-percent-opponent', 'score-name-opponent']]
            boxes = [element.bounding_box() for element in elements]
            assert all(boxes[i]['x'] + boxes[i]['width'] <= boxes[i + 1]['x'] + 1 for i in range(len(boxes) - 1)), boxes
            assert elements[0].evaluate('(el) => getComputedStyle(el).color') == 'rgb(3, 105, 161)'
            assert elements[-1].evaluate('(el) => getComputedStyle(el).color') == 'rgb(185, 28, 28)'
            name_widths = [elements[i].evaluate('(el) => el.clientWidth') for i in (0, -1)]
            assert min(name_widths) >= 24, f'board {width}px name clientWidth={name_widths}, expected >=24px'
            match['aScore'], match['bScore'] = 15000, 11000
            expect(board.get_by_test_id('match-score-mine')).to_have_text('15,000', timeout=2000)
            expect(board.get_by_test_id('match-score-opponent')).to_have_text('11,000', timeout=2000)
            name_widths = [elements[i].evaluate('(el) => el.clientWidth') for i in (0, -1)]
            assert min(name_widths) >= 24, f'board {width}px updated name clientWidth={name_widths}, expected >=24px'
        print(json.dumps({'width': width, 'mode': mode, 'nameWidths': name_widths, **geometry}), flush=True)
        if mode == 'empty':
            for label in ['진행·예정', '신청 현황', '새 신청', '이력']:
                menu.get_by_role('tab', name=label, exact=True).click()
                expect(menu.get_by_role('tab', name=label, exact=True)).to_have_attribute('aria-selected', 'true')
                page.screenshot(path=str(out / f'{width}-panel-{label}.png'))
    finally:
        page.close()


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium')
    try:
        for width, height in [(393, 844), (1440, 900)]:
            for mode in ['active', 'scheduled', 'incoming', 'empty', 'unjoined']:
                run(browser, width, height, mode)
        run(browser, 320, 568, 'empty')
    finally:
        browser.close()
