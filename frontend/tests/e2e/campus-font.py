"""Check visible campus text fonts in API mode; side panels are reported separately."""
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


# Intentional school-score numerals are the sole exception: .font-press-start.
SCAN = '''() => {
  const campus = [], side = [], exceptions = [];
  for (const e of document.querySelectorAll('[data-desktop-game] *, [data-game-workspace] * , #campus-profile *')) {
    if (e.closest('svg, [inert]') || !e.checkVisibility({checkOpacity:true, checkVisibilityCSS:true})) continue;
    const text = [...e.childNodes].filter(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim()).map(n => n.textContent.trim()).join(' ');
    if (!text) continue;
    const r = e.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
    let clipped = false;
    for (let p = e.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p), b = p.getBoundingClientRect();
      if ((/(hidden|clip|auto|scroll)/.test(s.overflowY) && (r.bottom <= b.top || r.top >= b.bottom)) ||
          (/(hidden|clip|auto|scroll)/.test(s.overflowX) && (r.right <= b.left || r.left >= b.right))) { clipped = true; break; }
    }
    if (clipped) continue;
    const font = getComputedStyle(e).fontFamily;
    const row = {text: text.slice(0, 80), cls: String(e.className), font};
    if (e.closest('.font-press-start')) { exceptions.push(row); continue; }
    if (/^['\"]?Maplestory(?:['\"]|,|$)/i.test(font)) continue;
    (e.closest('.game-workspace-side') ? side : campus).push(row);
  }
  return {campus, side, exceptions};
}'''


def open_visit(page, desktop):
    if not desktop:
        nav.open_route(page, '방문')
    else:
        page.get_by_role('textbox', name='학교 검색').first.fill('서울대학교')
        page.get_by_role('list', name='학교 목록').get_by_text('서울대학교', exact=True).first.click()
        menu = page.get_by_role('region', name='서울대학교 학교 메뉴')
        if not menu.is_visible():
            page.get_by_role('button', name='선택한 학교 서울대학교 메뉴').click()
        menu.get_by_role('button', name='캠퍼스 방문').click()
        expect(page.get_by_test_id('visit-tag').first).to_be_visible()


def check_horizontal_layout(page, mode, collapsed):
    button = page.get_by_role('button', name='넓게 보기')
    shown = button.is_visible()
    state = page.evaluate('''({ mode, shown }) => {
      const main = document.querySelector('main');
      const wrappers = [...document.querySelectorAll('#campus-profile, #campus-hud, #campus-bubble, #campus-chat')]
        .map(e => ({id: e.id, scrollWidth: e.scrollWidth, clientWidth: e.clientWidth}));
      const frame = document.querySelector(mode === 'mine' ? '[data-my-campus]' : '[data-visit-frame]').getBoundingClientRect();
      const b = shown ? document.querySelector('button[aria-label="넓게 보기"]')?.getBoundingClientRect() : null;
      const bubble = document.querySelector('#campus-bubble .rpg-speech-bubble')?.getBoundingClientRect();
      return {viewport: innerWidth, main: {scrollWidth: main.scrollWidth, clientWidth: main.clientWidth}, wrappers,
              frameRight: frame.right, button: b && {left: b.left, right: b.right, top: b.top}, bubble: bubble && {right: bubble.right, bottom: bubble.bottom}};
    }''', {'mode': mode, 'shown': shown})
    print(json.dumps({'layout': f'{page.viewport_size["width"]}-{mode}-{"collapsed" if collapsed else "expanded"}', **state}, ensure_ascii=False), flush=True)
    if shown:
        assert state['button']['left'] >= 0 and state['button']['right'] <= state['viewport'], state
        assert state['button']['right'] <= state['frameRight'] + 0.5, state
        assert state['bubble']['bottom'] <= state['button']['top'] or state['bubble']['right'] <= state['button']['left'], state
    assert state['main']['scrollWidth'] <= state['main']['clientWidth'], state
    assert all(w['scrollWidth'] <= w['clientWidth'] for w in state['wrappers']), state


failures = []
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
    for width, height, mode, collapsed in [
        (393, 660, 'mine', False), (393, 660, 'mine', True),
        (393, 660, 'attack', False), (393, 660, 'attack', True),
        (393, 660, 'assist', False), (393, 660, 'assist', True),
        (1440, 900, 'mine', False), (1440, 900, 'attack', False), (1440, 900, 'assist', False),
        (320, 568, 'mine', False), (320, 568, 'mine', True),
        (320, 568, 'attack', True), (320, 568, 'assist', True),
    ]:
        desktop = width == 1440
        page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=not desktop, is_mobile=not desktop, reduced_motion='reduce')
        page.route('**/api/v1/**', fixture(mode == 'assist'))
        page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
        expect(page.get_by_test_id('match-score-band').first).to_be_visible()
        if mode != 'mine':
            open_visit(page, desktop)
            expect(page.get_by_role('button', name=f'서울대학교 캠퍼스 {"지원" if mode == "assist" else "공격"}')).to_be_visible()
        if collapsed:
            page.get_by_role('button', name='넓게 보기').click()
            expect(page.get_by_role('button', name='원래대로')).to_be_visible()
            hud = page.locator('.campus-compact-hud')
            metrics = hud.evaluate('''e => {
              const name = e.querySelector('[title]'), range = document.createRange();
              range.setStart(name.firstChild, 0); range.setEnd(name.firstChild, 4);
              const word = range.getBoundingClientRect(), box = name.getBoundingClientRect();
              const children = [...e.children].filter(x => x.getClientRects().length).map(x => x.getBoundingClientRect());
              return {wordRight: word.right, nameRight: box.right, rowTops: children.map(r => r.top), rankVisible: !!e.querySelector('.campus-compact-rank').getClientRects().length};
            }''')
            assert metrics['wordRight'] <= metrics['nameRight'] + 0.5, metrics
            assert max(metrics['rowTops']) - min(metrics['rowTops']) < 20, metrics
            if width == 320:
                assert not metrics['rankVisible'], metrics
            print(json.dumps({'hud': f'{width}-{mode}', **metrics}, ensure_ascii=False), flush=True)
        page.wait_for_timeout(400)
        if desktop:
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
        report = page.evaluate(SCAN)
        label = f'{width}-{mode}-{"collapsed" if collapsed else "expanded"}'
        print(json.dumps({'case': label, **report}, ensure_ascii=False), flush=True)
        failures.extend((label, row) for row in report['campus'])
        page.screenshot(path=str(OUT / f'{label}.png'))
        page.close()
    browser.close()
assert not failures, f'non-Maplestory campus text: {failures}'
