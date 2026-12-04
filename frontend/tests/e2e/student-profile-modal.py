"""SCRUM-424 real Chromium modal, focus, nested Escape and API fixtures."""
import importlib.util
import json
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

spec = importlib.util.spec_from_file_location('nav', Path(__file__).with_name('bottom-nav-fixed.py'))
assert spec and spec.loader
nav = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nav)
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3320/'
SHOTS = Path('.agents/agent-workflow/frontend-polish-261204/step6/pi-shots')
SHOTS.mkdir(parents=True, exist_ok=True)
PROFILE = {'id': 42, 'nickname': '학생', 'profileImageUrl': None,
           'university': {'id': 5, 'name': '서울대학교', 'logoUrl': None},
           'department': {'id': 7, 'name': '컴퓨터학과'}, 'clicker': {'level': 2, 'clickPower': 20},
           'totalContribScore': 1234, 'totalAttackScore': 567}
ROWS = [{'id': i, 'content': f'응원{i}', 'likeCount': 0, 'likedByMe': False,
         'author': {'userId': uid, 'nickname': name, 'universityName': '서울대학교'},
         'createdAt': '2026-12-04T12:00:00Z'} for i, uid, name in
        [(1, 42, '학생'), (2, None, '탈퇴학생'), (3, 501, '검증 학생'), (4, 43, '없는학생')]]


def run(browser, width, height, screen):
    page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=True,
                            is_mobile=width < 600, reduced_motion='reduce')
    paths = []
    def api(route):
        path = urlsplit(route.request.url).path.removeprefix('/api/v1')
        if path.endswith('/guestbooks'):
            route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': {'items': ROWS, 'nextCursor': None, 'hasNext': False}})
        elif path == '/map/universities':
            route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': [{'rank': 1, 'universityId': 5, 'name': '서울대학교', 'logoUrl': None, 'totalScore': 1000, 'latitude': None, 'longitude': None}]})
        elif path.startswith('/users/') and path.endswith('/profile'):
            paths.append(path)
            if path == '/users/43/profile':
                route.fulfill(status=404, json={'code': 'USER_NOT_FOUND', 'message': '없음', 'data': None})
            else:
                time.sleep(0.3)
                data = {**PROFILE, 'id': 501, 'nickname': '검증 학생'} if path == '/users/501/profile' else PROFILE
                route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': data})
        elif path == '/auth/logout':
            route.fulfill(status=204)
        else:
            nav.fixture(route)
    page.route('**/api/v1/**', api)
    try:
        page.goto(URL, wait_until='networkidle')
        if screen == 'visit':
            if width >= 600:
                panel = page.get_by_role('complementary', name='전국 경쟁 패널')
                panel.get_by_role('tab', name='지도', exact=True).click()
                panel.get_by_role('button', name='학교 목록 펼치기', exact=False).click()
                schools = panel.get_by_role('region', name='학교 목록')
                schools.get_by_role('button', name='서울대학교', exact=True).click()
                panel.get_by_role('button', name='선택한 학교 서울대학교 메뉴').click()
                page.get_by_role('region', name='서울대학교 학교 메뉴').get_by_role('button', name='캠퍼스 방문').click()
                expect(page.get_by_test_id('visit-tag')).to_be_visible()
            else:
                nav.open_route(page, '방문')
            page.get_by_role('button', name='서울대학교 방명록 보기').click()
        elif screen == 'panel':
            page.get_by_role('complementary', name='학교 패널').get_by_role('tab', name='방명록', exact=True).click()
        else:
            page.get_by_role('button', name='우리 학교 방명록 보기').click()
        trigger = page.get_by_role('button', name='학생 학생 정보 보기', exact=True)
        expect(trigger).to_be_visible()
        assert page.get_by_role('button', name='탈퇴학생 학생 정보 보기').count() == 0
        assert page.get_by_text('탈퇴학생', exact=True).evaluate('(el) => el.tagName') == 'STRONG'
        assert paths == [], paths
        trigger.focus()
        trigger.click()
        dialog = page.get_by_role('dialog', name='학생 정보')
        expect(dialog).to_be_visible()
        expect(dialog.get_by_role('button', name='닫기')).to_be_focused()
        card = dialog.get_by_role('region', name='학생 학생 정보')
        expect(card).to_be_visible()
        for text in ['서울대학교', '컴퓨터학과', 'Lv.2 · 클릭당 20점', '1,234점', '567점']:
            expect(card.get_by_text(text, exact=True)).to_be_visible()
        assert '학교 이메일' not in card.inner_text()
        box = dialog.bounding_box()
        assert box and box['x'] >= 0 and box['y'] >= 0 and box['x'] + box['width'] <= width + 1 and box['y'] + box['height'] <= height + 1, box
        if width == 393 and screen == 'mine':
            page.screenshot(path=str(SHOTS / '393-student-profile.png'))
        assert paths == ['/users/42/profile'], paths
        page.keyboard.press('Escape')
        expect(dialog).to_have_count(0)
        expect(trigger).to_be_focused()
        expect(page.get_by_text('응원0', exact=True)).to_have_count(0)  # Fixture uses ID-based content.
        expect(page.get_by_text('응원1', exact=True)).to_be_visible()
        if width < 600:
            expect(page.get_by_role('dialog', name='우리 학교 방명록' if screen == 'mine' else '서울대학교 방명록')).to_be_visible()
        page.get_by_role('button', name='없는학생 학생 정보 보기').click()
        expect(dialog.get_by_text('탈퇴했거나 찾을 수 없는 학생이에요.')).to_be_visible()
        assert dialog.get_by_role('button', name='다시 시도').count() == 0
        dialog.get_by_role('button', name='닫기').click()
        page.get_by_role('button', name='검증 학생 학생 정보 보기', exact=True).click()
        expect(dialog.get_by_role('region', name='검증 학생 학생 정보')).to_be_visible()
        assert paths[-1] == '/users/501/profile'
        dialog.get_by_role('button', name='닫기').click()
        print(json.dumps({'viewport': [width, height], 'screen': screen, 'dialog': box,
                          'escape': 'profile only', 'focus': 'trigger', 'requests': paths, '404': True}, ensure_ascii=False), flush=True)
        if width == 393 and screen == 'mine':
            page.get_by_role('dialog', name='우리 학교 방명록').get_by_role('button', name='방명록 닫기').click()
            page.locator('summary.game-profile-trigger').click()
            page.get_by_role('button', name='내 정보', exact=True).click()
            expect(page.get_by_role('region', name='내 프로필')).to_be_visible()
            page.screenshot(path=str(SHOTS / '393-my-info.png'))
    finally:
        page.close()


def guest(browser):
    page = browser.new_page(viewport={'width': 393, 'height': 660}, has_touch=True, is_mobile=True)
    requests = []
    page.on('pageerror', lambda error: print(f'guest pageerror: {error}', flush=True))
    page.on('console', lambda message: print(f'guest console: {message.text}', flush=True) if message.type == 'error' else None)
    html = '''<!doctype html><html><body><div id="root"></div>
    <script type="module">import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window);
      window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => (type) => type; window.__vite_plugin_react_preamble_installed__ = true;</script>
    <script type="module">
      import runtime from '/node_modules/.vite/deps/react_jsx-runtime.js';
      import client from '/node_modules/.vite/deps/react-dom_client.js';
      const { jsx } = runtime; const { createRoot } = client;
      import { ApiProvider } from '/src/api/ApiProvider.tsx';
      import { ApiGuestbookBottomSheet } from '/src/components/ApiGuestbookBottomSheet.tsx';
      import '/src/index.css';
      createRoot(document.getElementById('root')).render(jsx(ApiProvider, {children:
        jsx(ApiGuestbookBottomSheet, {universityId: 5, schoolName: '서울대학교', onGoToLogin: () => { document.body.dataset.login = 'yes'; }})}));
    </script></body></html>'''
    page.route('**/__guest_harness', lambda route: route.fulfill(status=200, content_type='text/html', body=html))
    def api(route):
        path = urlsplit(route.request.url).path
        if path.endswith('/guestbooks'):
            route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': {'items': ROWS, 'nextCursor': None, 'hasNext': False}})
        else:
            requests.append(path)
            route.fulfill(status=404, json={'code': 'NOT_FOUND', 'message': '', 'data': None})
    page.route('**/api/v1/**', api)
    try:
        page.goto(URL.rstrip('/') + '/__guest_harness', wait_until='networkidle')
        page.get_by_role('button', name='학생 학생 정보 보기', exact=True).click()
        dialog = page.get_by_role('dialog', name='학생 정보')
        expect(dialog.get_by_text('로그인하면 학생 정보를 볼 수 있어요.')).to_be_visible()
        assert not requests, requests
        dialog.get_by_role('button', name='로그인').click()
        expect(dialog).to_have_count(0)
        assert page.locator('body').get_attribute('data-login') == 'yes'
        print('PASS signed-out fixture: prompt, login callback, zero profile requests', flush=True)
    finally:
        page.close()


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])
    try:
        for width, height in [(1280, 800), (375, 667), (393, 660)]:
            for screen in (['mine', 'visit', 'panel'] if width == 1280 else ['mine', 'visit']):
                run(browser, width, height, screen)
        guest(browser)
    finally:
        browser.close()
