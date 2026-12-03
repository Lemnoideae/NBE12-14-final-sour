"""Exercise the campus score band in Chromium against fixed API responses."""
import importlib.util
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

spec = importlib.util.spec_from_file_location('nav', Path(__file__).with_name('bottom-nav-fixed.py'))
assert spec is not None and spec.loader is not None
nav = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nav)
out = Path('.agents/agent-workflow/alliance-match-followup-261203/step-2/attempt-2/pi-shots')
out.mkdir(parents=True, exist_ok=True)


def run(browser, width, mode):
    heights = {320: 568, 360: 740, 393: 844, 1440: 900}
    page = browser.new_page(viewport={'width': width, 'height': heights[width]}, has_touch=width != 1440, reduced_motion='reduce')
    end = (datetime.now(UTC) + (timedelta(hours=9999, minutes=59, seconds=30) if mode == 'active-long' else timedelta(hours=-1 if mode == 'settlement' else 2))).isoformat()
    mine = {'id': 25, 'name': '아주길고긴우리연합이름입니다', 'status': 'IN_MATCH', 'durationHours': 24, 'expiredAt': '2099-01-01T00:00:00Z', 'totalScore': 0}
    match = {'id': 31, 'allianceAId': 25, 'allianceBId': 26, 'winnerAllianceId': None, 'status': 'IN_PROGRESS', 'durationHours': 3,
             'requestExpiredAt': '2099-01-01T00:00:00Z', 'scheduledStartAt': None, 'startedAt': '2026-01-01T00:00:00Z', 'endedAt': end, 'aScore': 12340, 'bScore': 9870}
    item = {**match, 'opponent': {'id': 26, 'name': '아주길고긴상대연합이름입니다'}, 'direction': 'OUTGOING', 'myScore': None, 'opponentScore': None, 'result': None}
    def fixture(route):
        path = urlsplit(route.request.url).path.removeprefix('/api/v1')
        if path == '/alliances/me':
            data = None if mode == 'none' else mine
        elif path == '/alliances/25/matches':
            data = {'items': [item], 'nextCursor': None}
        elif path == '/alliances/matches/31':
            data = match
        elif path in ('/alliances/25/universities',):
            data = []
        else:
            return nav.fixture(route)
        route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': data})
    try:
        page.route('**/api/v1/**', fixture)
        page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
        band = page.get_by_test_id('match-score-band')
        if mode == 'none':
            expect(band).to_have_count(0)
            page.screenshot(path=str(out / f'{width}-none.png'))
            print(json.dumps({'width': width, 'mode': mode, 'band': 0}), flush=True)
            return
        expect(band).to_be_visible()
        if mode == 'settlement':
            expect(band).to_contain_text('정산 대기 중')
        else:
            expect(band).to_contain_text('남은 시간')
        area = page.get_by_role('button', name='캠퍼스 클릭 영역')
        expect(area).to_be_visible()
        b, a = band.bounding_box(), area.bounding_box()
        assert b and a and b['y'] + b['height'] <= a['y'] + 1, (b, a)
        scores = {}
        for side, value in [('mine', '12,340'), ('opponent', '9,870')]:
            element = page.get_by_test_id(f'match-score-{side}')
            expect(element).to_have_text(value)
            metrics = element.evaluate('el => { const r = el.getBoundingClientRect(); return {scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, left: r.left, right: r.right, top: r.top, bottom: r.bottom}; }')
            assert metrics['scrollWidth'] <= metrics['clientWidth'], metrics
            assert b['x'] <= metrics['left'] and metrics['right'] <= b['x'] + b['width'] and b['y'] <= metrics['top'] and metrics['bottom'] <= b['y'] + b['height'], (b, metrics)
            scores[side] = metrics
        selectors = ['score-name-mine', 'score-percent-mine', 'match-score-mine', 'score-bar', 'match-score-opponent', 'score-percent-opponent', 'score-name-opponent']
        elements = [band.get_by_test_id(name) for name in selectors]
        boxes = [element.bounding_box() for element in elements]
        assert all(box and b['x'] <= box['x'] and box['x'] + box['width'] <= b['x'] + b['width']
                   and b['y'] <= box['y'] and box['y'] + box['height'] <= b['y'] + b['height'] for box in boxes), boxes
        assert all(boxes[i]['x'] + boxes[i]['width'] <= boxes[i + 1]['x'] + 1 for i in range(len(boxes) - 1)), boxes
        for element in elements[1:-1]:
            assert element.evaluate('(el) => el.scrollWidth <= el.clientWidth'), element.inner_text()
        assert elements[3].bounding_box()['width'] >= 32
        assert elements[0].evaluate('(el) => getComputedStyle(el).color') == 'rgb(3, 105, 161)'
        assert elements[-1].evaluate('(el) => getComputedStyle(el).color') == 'rgb(185, 28, 28)'
        name_widths = [elements[i].evaluate('(el) => el.clientWidth') for i in (0, -1)]
        assert min(name_widths) >= 24, f'band {width}px name clientWidth={name_widths}, expected >=24px'
        if width == 320:
            assert elements[0].evaluate('(el) => el.scrollWidth > el.clientWidth')
        page.screenshot(path=str(out / f'band-{width}-{mode}.png'))
        if mode == 'active':
            match['aScore'], match['bScore'] = 15000, 11000
            expect(band.get_by_test_id('match-score-mine')).to_have_text('15,000', timeout=2000)
            expect(band.get_by_test_id('match-score-opponent')).to_have_text('11,000', timeout=2000)
        print(json.dumps({'width': width, 'mode': mode, 'nameWidths': name_widths, 'band': b, 'campus': a, 'scores': scores}, ensure_ascii=False), flush=True)
        if mode == 'active-long':
            return
        band.click()
        heading = page.locator('#alliance-matches')
        expect(heading).to_be_visible()
        expect(heading).to_be_focused()
        expect(page.get_by_role('tab', name='대결', exact=True)).to_have_attribute('aria-selected', 'true')
        page.screenshot(path=str(out / f'{width}-{mode}-navigation.png'))
    finally:
        page.close()


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium')
    try:
        for width in (320, 360, 393, 1440):
            for mode in ('active', 'settlement', 'none'):
                run(browser, width, mode)
        for width in (320, 360, 393):
            run(browser, width, 'active-long')
    finally:
        browser.close()
