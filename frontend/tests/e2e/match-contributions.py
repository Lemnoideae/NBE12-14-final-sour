"""Verify school contribution text reflows in the match summary with fixed API data."""
import importlib.util
import json
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

spec = importlib.util.spec_from_file_location('nav', Path(__file__).with_name('bottom-nav-fixed.py'))
assert spec and spec.loader
nav = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nav)
out = Path('.agents/agent-workflow/frontend-polish-261204/step9/pi-shots')
out.mkdir(parents=True, exist_ok=True)
mine = {'id': 25, 'name': '우리연합', 'status': 'IN_MATCH', 'durationHours': 24, 'expiredAt': '2099-01-01T00:00:00Z', 'totalScore': 0}
long_name = '아주긴학교이름' * 20
match = {'id': 31, 'allianceAId': 25, 'allianceBId': 26, 'winnerAllianceId': None, 'status': 'IN_PROGRESS', 'durationHours': 3,
         'requestExpiredAt': '2099-01-01T00:00:00Z', 'scheduledStartAt': None, 'startedAt': '2026-01-01T00:00:00Z',
         'endedAt': '2099-01-02T00:00:00Z', 'aScore': 19900, 'bScore': 100,
         'contributions': [{'allianceId': 25, 'universityId': 1, 'universityName': long_name, 'score': 12340},
                           {'allianceId': 25, 'universityId': 2, 'universityName': '크로플대학교', 'score': 7560},
                           {'allianceId': 26, 'universityId': 3, 'universityName': '상대학교', 'score': 100}]}
row = {**match, 'opponent': {'id': 26, 'name': '상대연합'}, 'direction': 'OUTGOING', 'myScore': None, 'opponentScore': None, 'result': None}


def fixture(route):
    url = urlsplit(route.request.url)
    path = url.path.removeprefix('/api/v1')
    if path == '/alliances/me':
        data = mine
    elif path == '/alliances/25/matches':
        status = parse_qs(url.query).get('status', [''])[0]
        data = {'items': [row] if status == 'IN_PROGRESS' else [], 'nextCursor': None}
    elif path == '/alliances/matches/31':
        data = match
    elif path == '/alliances/25/universities':
        data = []
    else:
        return nav.fixture(route)
    route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': data})


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium')
    for width, height in [(375, 667), (393, 660), (1280, 800)]:
        page = browser.new_page(viewport={'width': width, 'height': height}, reduced_motion='reduce')
        page.route('**/api/v1/**', fixture)
        page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
        if width < 600:
            page.get_by_role('button', name='연합·대결').click()
        else:
            page.get_by_role('complementary', name='전국 경쟁 패널').get_by_role('tab', name='연합 대결').click()
        page.get_by_role('tablist', name='연합 메뉴').get_by_role('tab', name='대결', exact=True).click()
        board = page.get_by_role('region', name='대결 현황')
        line = board.get_by_test_id('match-contributions')
        expect(line).to_be_visible()
        expect(line).to_have_text(f'{long_name} 12,340점 (62%) · 크로플대학교 7,560점 (38%)')
        metrics = line.evaluate('''el => { const r = el.getBoundingClientRect(), b = el.closest('section').getBoundingClientRect();
          const s = el.parentElement.querySelector('[data-testid=score-status]').getBoundingClientRect();
          return {scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, left: r.left, right: r.right,
            top: r.top, bottom: r.bottom, boardLeft: b.left, boardRight: b.right, statusBottom: s.bottom}; }''')
        assert metrics['scrollWidth'] <= metrics['clientWidth'], metrics
        assert metrics['left'] >= metrics['boardLeft'] and metrics['right'] <= metrics['boardRight'], metrics
        assert metrics['top'] >= metrics['statusBottom'], metrics
        print(json.dumps({'viewport': f'{width}x{height}', **metrics}, ensure_ascii=False), flush=True)
        if width == 375:
            line.scroll_into_view_if_needed()
            page.screenshot(path=str(out / '375-contributions.png'))
        page.close()
    browser.close()
