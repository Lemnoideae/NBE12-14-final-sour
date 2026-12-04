"""Fixed-fixture Chromium check: alliance lists filter through a search field under their heading, no 번호로 찾기."""
import importlib.util
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

spec = importlib.util.spec_from_file_location('nav', Path(__file__).with_name('bottom-nav-fixed.py'))
assert spec and spec.loader
nav = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nav)
out = Path('.agents/agent-workflow/frontend-polish-261204/step7/pi-shots')
out.mkdir(parents=True, exist_ok=True)
base = {'id': 25, 'name': '우리연합', 'status': 'ACTIVE', 'durationHours': 24,
        'expiredAt': '2099-01-01T00:00:00Z', 'totalScore': 0, 'memberCount': 2}


def fixture(route):
    path = urlsplit(route.request.url).path.removeprefix('/api/v1')
    data = {'/alliances/me': base, '/alliances': {'items': [{**base, 'id': 26, 'name': '상대연합'}], 'nextCursor': None},
            '/alliances/25/universities': [], '/alliances/25/applications': {'items': [], 'nextCursor': None},
            '/alliances/applications/me': {'items': [], 'nextCursor': None},
            '/alliances/25/matches': {'items': [], 'nextCursor': None}}
    if path in data:
        route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': data[path]})
    else:
        nav.fixture(route)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium')
    for width, height in [(393, 660), (1280, 800)]:
        page = browser.new_page(viewport={'width': width, 'height': height}, reduced_motion='reduce')
        page.route('**/api/v1/**', fixture)
        page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
        if width < 600:
            page.get_by_role('button', name='연합·대결').click()
        else:
            page.get_by_role('complementary', name='전국 경쟁 패널').get_by_role('tab', name='연합 대결').click()
        menu = page.get_by_role('tablist', name='연합 메뉴')
        menu.get_by_role('tab', name='연합 찾기').click()
        scope = page.get_by_role('tabpanel', name='연합 찾기')
        expect(scope.get_by_role('button', name='번호로 찾기', exact=True)).to_have_count(0)
        expect(scope.get_by_role('searchbox', name='연합 검색', exact=True)).to_be_visible()
        menu.get_by_role('tab', name='가입 신청').click()
        scope = page.get_by_role('form', name='가입 신청 처리')
        expect(scope.get_by_role('button', name='번호로 찾기', exact=True)).to_have_count(0)
        expect(scope.get_by_role('searchbox', name='받은 가입 신청 검색', exact=True)).to_be_visible()
        menu.get_by_role('tab', name='대결', exact=True).click()
        match_menu = page.get_by_role('tablist', name='대결 메뉴')
        match_menu.get_by_role('tab', name='새 신청').click()
        scope = page.get_by_role('form', name='대결 신청')
        expect(scope.get_by_role('searchbox', name='상대 연합 검색', exact=True)).to_be_visible()
        pick = scope.get_by_role('button', name='상대연합 선택')
        pick.click()
        expect(pick).to_have_attribute('aria-pressed', 'true')
        if width == 393:
            pick.scroll_into_view_if_needed()
            page.screenshot(path=str(out / 'selected-opponent.png'))
        match_menu.get_by_role('tab', name='신청 현황').click()
        scope = page.get_by_role('tabpanel', name='신청 현황')
        expect(scope.get_by_role('button', name='번호로 찾기', exact=True)).to_have_count(0)
        expect(scope.get_by_role('searchbox', name='보낸 대결 신청 검색', exact=True)).to_be_visible()
        page.close()
    browser.close()
