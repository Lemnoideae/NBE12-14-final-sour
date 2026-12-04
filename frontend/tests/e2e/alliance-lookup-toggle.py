"""Fixed-fixture Chromium check for alliance number disclosures."""
import importlib.util
import json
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


def check(page, scope, title, label, key, button=None):
    listing = scope.get_by_role('heading', name=title, exact=True).locator('..')
    toggle = scope.get_by_role('button', name='번호로 찾기', exact=True)
    expect(toggle).to_have_attribute('aria-expanded', 'false')
    field = scope.get_by_role('textbox', name=label, exact=True)
    assert field.count() == 0
    a, b = listing.bounding_box(), toggle.bounding_box()
    assert a and b and a['y'] + a['height'] <= b['y'] + 1, (key, a, b)
    geometry = toggle.evaluate('''el => ({width: el.getBoundingClientRect().width,
      parentWidth: el.parentElement.getBoundingClientRect().width,
      panelDisplay: getComputedStyle(document.getElementById(el.getAttribute('aria-controls'))).display})''')
    assert geometry['panelDisplay'] == 'none', (key, geometry)
    toggle.scroll_into_view_if_needed()
    if page.viewport_size['width'] == 393:
        page.screenshot(path=str(out / f'{key}-closed.png'))
    toggle.click()
    expect(field).to_be_visible()
    measurement = {'listBottom': a['y'] + a['height'], 'toggleTop': b['y'], **geometry}
    if key == 'applications':
        x, y = field.bounding_box(), scope.get_by_role('button', name='승인', exact=True).bounding_box()
        assert x and y
        measurement['inputToApproveGap'] = y['y'] - (x['y'] + x['height'])
    if key == 'new':
        x, y = scope.locator('label').filter(has_text='상대 연합 ID').bounding_box(), field.bounding_box()
        assert x and y
        measurement['labelToInputGap'] = y['y'] - (x['y'] + x['height'])
    if button:
        x, y = field.bounding_box(), scope.get_by_role('button', name=button, exact=True).bounding_box()
        assert x and y and abs(x['y'] - y['y']) <= 2, (key, x, y)
        measurement['inputTop'], measurement['buttonTop'] = x['y'], y['y']
    field.scroll_into_view_if_needed()
    if page.viewport_size['width'] == 393:
        page.screenshot(path=str(out / f'{key}-open.png'))
    print(json.dumps({'viewport': page.viewport_size, 'screen': key, **measurement}, ensure_ascii=False), flush=True)
    return measurement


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
        measurements = [check(page, scope, '연합 목록', '연합 ID', 'search', '찾기')]
        menu.get_by_role('tab', name='가입 신청').click()
        scope = page.get_by_role('form', name='가입 신청 처리')
        measurements.append(check(page, scope, '받은 가입 신청', '신청 번호', 'applications'))
        menu.get_by_role('tab', name='대결', exact=True).click()
        match_menu = page.get_by_role('tablist', name='대결 메뉴')
        match_menu.get_by_role('tab', name='새 신청').click()
        scope = page.get_by_role('form', name='대결 신청')
        expect(scope.get_by_role('searchbox', name='상대 연합 ID', exact=True)).to_be_visible()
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
        widths = [item['width'] for item in measurements]
        assert max(widths) - min(widths) <= 2, widths
        assert all(item['width'] < item['parentWidth'] * 0.6 for item in measurements), measurements
        assert measurements[1]['inputToApproveGap'] >= 6, measurements[1]
        page.close()
    browser.close()
