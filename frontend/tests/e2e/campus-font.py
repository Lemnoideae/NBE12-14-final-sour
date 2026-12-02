"""Check campus layout bounds with fixed API responses."""
import importlib.util
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / '.agents/agent-workflow/campus-wide-view-261202/step3/pi-shots'
OUT.mkdir(parents=True, exist_ok=True)
spec = importlib.util.spec_from_file_location('nav', Path(__file__).with_name('bottom-nav-fixed.py'))
assert spec is not None and spec.loader is not None
nav = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nav)
end = (datetime.now(UTC) + timedelta(hours=2)).isoformat()
mine = {'id': 25, 'name': '우리연합', 'status': 'IN_MATCH', 'durationHours': 24, 'expiredAt': '2099-01-01T00:00:00Z', 'totalScore': 0}
match = {'id': 31, 'allianceAId': 25, 'allianceBId': 26, 'winnerAllianceId': None, 'status': 'IN_PROGRESS', 'durationHours': 3,
         'requestExpiredAt': '2099-01-01T00:00:00Z', 'scheduledStartAt': None, 'startedAt': '2026-01-01T00:00:00Z', 'endedAt': end, 'aScore': 12340, 'bScore': 9870}
item = {**match, 'opponent': {'id': 26, 'name': '상대연합'}, 'direction': 'OUTGOING', 'myScore': None, 'opponentScore': None, 'result': None}


def fixture(ally):
    def handle(route):
        path = urlsplit(route.request.url).path.removeprefix('/api/v1')
        if path == '/alliances/me':
            data = mine
        elif path == '/alliances/25/matches':
            data = {'items': [item], 'nextCursor': None}
        elif path == '/alliances/matches/31':
            data = match
        elif path == '/alliances/25/universities':
            data = []
        elif path.startswith('/universities/') and path.count('/') == 2:
            data = {'id': int(path.split('/')[-1]), 'name': '서울대학교', 'logoUrl': None, 'totalScore': 0, 'rank': 1,
                    'memberCount': 0, 'topDepartments': [], 'topContributors': [], 'isMyUniversity': False, 'isMyAlly': ally, 'rankChange': None}
        else:
            return nav.fixture(route)
        route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': data})
    return handle


def open_visit(page, desktop):
    if not desktop:
        nav.open_route(page, '방문')
    else:
        page.get_by_role('textbox', name='학교 검색').first.fill('서울대학교')
        page.get_by_role('list', name='학교 목록').get_by_text('서울대학교', exact=True).first.click()
        page.get_by_role('button', name='선택한 학교 서울대학교 방문').click()
        expect(page.get_by_test_id('visit-tag').first).to_be_visible()


def check_horizontal_layout(page, mode, collapsed):
    button = page.get_by_role('button', name='넓게 보기')
    shown = button.is_visible()
    state = page.evaluate('''({ mode, shown }) => {
      const main = document.querySelector('main');
      const wrappers = [...document.querySelectorAll('#campus-profile, #campus-hud, #campus-bubble, #campus-chat')]
        .map(e => ({id: e.id, scrollWidth: e.scrollWidth, clientWidth: e.clientWidth}));
      const frame = document.querySelector(mode === 'mine' ? '[data-my-campus]' : '[data-visit-frame]').getBoundingClientRect();
      const b = shown ? [...document.querySelectorAll('button')].find(e => e.textContent.includes('넓게 보기')).getBoundingClientRect() : null;
      const bubble = document.querySelector('#campus-bubble .rpg-speech-bubble')?.getBoundingClientRect();
      return {viewport: innerWidth, main: {scrollWidth: main.scrollWidth, clientWidth: main.clientWidth}, wrappers,
              frameRight: frame.right, button: b && {left: b.left, right: b.right}, bubbleRight: bubble?.right};
    }''', {'mode': mode, 'shown': shown})
    print(json.dumps({'layout': f'{page.viewport_size["width"]}-{mode}-{"collapsed" if collapsed else "expanded"}', **state}, ensure_ascii=False), flush=True)
    if shown:
        assert state['button']['left'] >= 0 and state['button']['right'] <= state['viewport'], state
        assert state['button']['right'] <= state['frameRight'] + 0.5, state
        assert state['bubbleRight'] <= state['button']['left'], state
    assert state['main']['scrollWidth'] <= state['main']['clientWidth'], state
    assert all(w['scrollWidth'] <= w['clientWidth'] for w in state['wrappers']), state


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium')
    for width, height in [(320, 568), (360, 740), (393, 660)]:
        for mode in ('mine', 'attack', 'assist'):
            for collapsed in (False, True):
                page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=True, is_mobile=True, reduced_motion='reduce')
                page.add_init_script(f"localStorage.setItem('campus-wide-view', '{str(collapsed).lower()}')")
                page.route('**/api/v1/**', fixture(mode == 'assist'))
                page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
                if mode != 'mine':
                    open_visit(page, False)
                page.wait_for_timeout(400)
                check_horizontal_layout(page, mode, collapsed)
                if not collapsed and ((mode == 'mine' and width in (320, 393)) or (mode == 'attack' and width == 320)):
                    page.screenshot(path=str(OUT / f'{width}-{mode}-expanded-fix1.png'))
                page.close()
    for mode in ('mine', 'attack', 'assist'):
        page = browser.new_page(viewport={'width': 1440, 'height': 900}, reduced_motion='reduce')
        page.route('**/api/v1/**', fixture(mode == 'assist'))
        page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
        if mode != 'mine':
            open_visit(page, True)
        page.wait_for_timeout(400)
        layout = '''() => Object.fromEntries(['.game-top-bar', '.game-workspace-side', '.game-workspace-center', '[data-campus-stage]', 'nav'].map(s => {
          const e = document.querySelector(s), r = e?.getBoundingClientRect();
          return [s, r && [r.x, r.y, r.width, r.height]];
        }))'''
        current = page.evaluate(layout)
        override = page.add_style_tag(content='.campus-collapse { grid-template-columns: none !important; }')
        baseline = page.evaluate(layout)
        override.evaluate('e => e.remove()')
        print(json.dumps({'desktopLayout': mode, 'before': baseline, 'after': current}, ensure_ascii=False), flush=True)
        assert current == baseline, (current, baseline)
        page.close()
    browser.close()
