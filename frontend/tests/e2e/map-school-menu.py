"""Chromium API-mode map school action menu smoke test."""
import importlib.util
import sys
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

spec = importlib.util.spec_from_file_location('nav', Path(__file__).with_name('bottom-nav-fixed.py'))
assert spec is not None and spec.loader is not None
nav = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nav)


def verify(browser, url, width, height):
    phone = width < 1024
    page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=phone, reduced_motion='reduce')
    def fixture(route):
        path = urlsplit(route.request.url).path.removeprefix('/api/v1')
        if path == '/map/universities':
            data = [{'rank': 1, 'universityId': 5, 'name': '서울대학교', 'logoUrl': None, 'totalScore': 1000, 'libraries': []}]
        elif path.endswith('/alliance') and path.startswith('/universities/'):
            data = {'id': 25, 'name': '테스트 연합', 'status': 'ACTIVE', 'joinable': True} if path == '/universities/8/alliance' else None
        elif path == '/universities/5':
            data = {'id': 5, 'name': '서울대학교', 'logoUrl': None, 'totalScore': 1000, 'rank': 1, 'memberCount': 0,
                    'topDepartments': [], 'topContributors': [], 'isMyUniversity': False, 'isMyAlly': False, 'rankChange': None}
        else:
            return nav.fixture(route)
        route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': data})
    def activate(locator):
        locator.tap() if phone else locator.click()
    try:
        page.route('**/api/v1/**', fixture)
        page.goto(url, wait_until='networkidle')
        if phone:
            nav.tab(page, '지도')
            scope = page
        else:
            scope = page.get_by_role('complementary', name='전국 경쟁 패널')
            scope.get_by_role('tab', name='지도', exact=True).click()
        card = scope.get_by_role('group', name='전국 TOP 3')
        top = card.get_by_role('button', name='서울대학교 전국 1위')
        activate(top)
        menu = page.get_by_role('region', name='서울대학교 학교 메뉴')
        expect(menu).to_be_visible()
        if phone:
            expect(scope.get_by_role('region', name='지도 조작 안내')).to_have_count(0)
            expect(scope.get_by_role('button', name='학교 선택 해제')).to_have_count(0)
        else:
            opener = scope.get_by_role('button', name='선택한 학교 서울대학교 메뉴')
            clear = scope.get_by_role('button', name='학교 선택 해제')
            a, b = opener.bounding_box(), clear.bounding_box()
            assert a and b and min(a['width'], a['height'], b['width'], b['height']) >= 44 and abs(a['height'] - b['height']) <= 1, (a, b)
        expect(menu.locator('button svg[aria-hidden="true"]')).to_have_count(3)
        invite = menu.get_by_role('button', name='연합 초대', exact=True)
        expect(invite).to_be_enabled()
        disabled = menu.get_by_role('button', name='연합 가입 신청', exact=True)
        expect(disabled).to_be_disabled()
        assert disabled.evaluate('e => getComputedStyle(e).backgroundColor') == 'rgb(224, 224, 224)'
        activate(invite)
        expect(menu.get_by_role('button', name='초대 보내기')).to_be_visible()
        activate(menu.get_by_role('button', name='취소'))
        page.keyboard.press('Escape')
        expect(menu).to_be_hidden()
        expect(top).to_be_focused()
        activate(top)
        expect(menu).to_be_visible()
        box = menu.bounding_box()
        assert box and box['x'] >= 0 and box['y'] >= 0 and box['x'] + box['width'] <= width and box['y'] + box['height'] <= height, box
        activate(top)
        expect(menu).to_be_hidden()
        activate(scope.get_by_role('button', name='지역 선택하기'))
        group = scope.get_by_role('group', name='권역 선택')
        activate(group.get_by_role('button', name='수도권', exact=True))
        activate(group.get_by_role('button', name='서울', exact=True))
        pin = scope.get_by_test_id('map-area').get_by_role('button', name='서울대학교 전국 1위')
        activate(pin)
        expect(menu).to_be_visible()
        activate(pin)
        expect(menu).to_be_hidden()
        page.wait_for_timeout(500)
        pin.dblclick()
        expect(page.get_by_test_id('visit-tag')).to_have_count(0)
        # A double click consists of two clicks and toggles twice; the menu is closed again.
        expect(menu).to_be_hidden()
        activate(pin)
        expect(menu).to_be_visible()
        box = menu.bounding_box()
        assert box and box['x'] >= 0 and box['y'] >= 0 and box['x'] + box['width'] <= width and box['y'] + box['height'] <= height, box
        activate(pin)
        expect(menu).to_be_hidden()
        activate(pin)
        if phone:
            area = scope.get_by_test_id('map-area')
            rect = area.bounding_box()
            assert rect
            page.touchscreen.tap(rect['x'] + 5, rect['y'] + 5)
            expect(menu).to_be_hidden()
            page.wait_for_timeout(400)
            expect(page.get_by_role('button', name='검색·목록 보기')).to_have_count(0)
            activate(pin)
        page.keyboard.press('Escape')
        expect(menu).to_be_hidden()
        activate(scope.get_by_role('button', name='학교 목록 펼치기', exact=False))
        activate(scope.get_by_role('region', name='학교 목록').get_by_role('button', name='서울대학교', exact=True))
        expect(scope.get_by_test_id('map-area')).to_have_attribute('data-region', '서울')
        expect(menu).to_be_visible()
        activate(menu.get_by_role('button', name='캠퍼스 방문'))
        expect(page.get_by_test_id('visit-tag')).to_be_visible()
        print(f'PASS {width}x{height}', flush=True)
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=sys.argv[2] if len(sys.argv) > 2 else None)
        try:
            for dimensions in [(1440, 900), (390, 844), (360, 800)]:
                verify(browser, sys.argv[1], *dimensions)
        finally:
            browser.close()
