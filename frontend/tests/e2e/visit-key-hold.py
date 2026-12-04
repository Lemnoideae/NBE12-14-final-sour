"""CDP key-repeat measurement against API-mode Vite with deterministic responses."""
import importlib.util
import json
import time
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

spec = importlib.util.spec_from_file_location('nav', Path(__file__).with_name('bottom-nav-fixed.py'))
assert spec is not None and spec.loader is not None
nav = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nav)


def measure(browser, ally, key):
    page = browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, reduced_motion='reduce')
    clicks = []
    def fixture(route):
        path = urlsplit(route.request.url).path.removeprefix('/api/v1')
        if path == '/map/universities':
            data = [{'rank': 1, 'universityId': 5, 'name': '서울대학교', 'logoUrl': None, 'totalScore': 1000, 'latitude': None, 'longitude': None}]
        elif path == '/universities/5':
            data = {'id': 5, 'name': '서울대학교', 'logoUrl': None, 'totalScore': 1000, 'rank': 1, 'memberCount': 0, 'topDepartments': [], 'topContributors': [], 'isMyUniversity': False, 'isMyAlly': ally, 'rankChange': None}
        elif path in ('/attacks', '/assists'):
            body = route.request.post_data_json
            clicks.append(body['clickCount'])
            data = {'acceptedClicks': body['clickCount'], 'damage': 1, 'assistScore': 1, 'multiplier': 1, 'isRival': False, 'targetUniversity': {'id': 5, 'name': '서울대학교', 'totalScore': 1000, 'rank': 1}, 'myAttackScore': 1, 'myContribScore': 1000, 'criticalIndex': [], 'damageRateIndex': []}
        elif path == '/universities/5/activity':
            data = {}
        else:
            return nav.fixture(route)
        route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': data})
    try:
        page.route('**/api/v1/**', fixture)
        page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
        nav.tab(page, '지도')
        page.get_by_role('textbox', name='학교 검색').fill('서울대학교')
        page.get_by_role('list', name='학교 목록').get_by_text('서울대학교', exact=True).tap()
        page.get_by_role('button', name='선택한 학교 서울대학교 메뉴').tap()
        page.get_by_role('region', name='서울대학교 학교 메뉴').get_by_role('button', name='캠퍼스 방문').tap()
        button = page.get_by_role('button', name='서울대학교 캠퍼스 ' + ('지원' if ally else '공격'))
        expect(button).to_be_enabled()
        button.focus()
        cdp = page.context.new_cdp_session(page)
        code, vk, text = ('Enter', 13, '\r') if key == 'Enter' else ('Space', 32, ' ')
        params = {'key': key if key == 'Enter' else ' ', 'code': code, 'windowsVirtualKeyCode': vk, 'nativeVirtualKeyCode': vk, 'text': text, 'unmodifiedText': text}
        cdp.send('Input.dispatchKeyEvent', {'type': 'keyDown', **params})
        for _ in range(15):
            time.sleep(.1)
            cdp.send('Input.dispatchKeyEvent', {'type': 'keyDown', 'autoRepeat': True, **params})
        cdp.send('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': params['key'], 'code': code, 'windowsVirtualKeyCode': vk})
        page.wait_for_timeout(2500)
        print(json.dumps({'action': 'assist' if ally else 'attack', 'key': key, 'tapCount': sum(clicks), 'requestBatches': clicks}, ensure_ascii=False), flush=True)
    finally:
        page.close()


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium')
    try:
        for ally in (False, True):
            for key in ('Enter', 'Space'):
                measure(browser, ally, key)
    finally:
        browser.close()
