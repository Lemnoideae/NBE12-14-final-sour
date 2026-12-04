"""Native Chromium CDP multitouch regression against API-mode Vite on port 3320."""
import importlib.util
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

spec = importlib.util.spec_from_file_location('nav', Path(__file__).with_name('bottom-nav-fixed.py'))
assert spec is not None and spec.loader is not None
nav = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nav)


def fixture(route):
    path = urlsplit(route.request.url).path.removeprefix('/api/v1')
    if path == '/map/universities':
        data = [{'rank': 1, 'universityId': 5, 'name': '서울대학교', 'logoUrl': None, 'totalScore': 1000, 'latitude': None, 'longitude': None}]
    elif path == '/universities/5':
        data = {'id': 5, 'name': '서울대학교', 'logoUrl': None, 'totalScore': 1000, 'rank': 1, 'memberCount': 0, 'topDepartments': [], 'topContributors': [], 'isMyUniversity': False, 'isMyAlly': False, 'rankChange': None}
    elif path == '/clicks':
        count = route.request.post_data_json['clickCount']
        data = {'acceptedClicks': count, 'earnedScore': count, 'multiplier': 1, 'myContribScore': 1000, 'university': {'id': 8, 'totalScore': 1000, 'rank': 1, 'logoUrl': ''}, 'department': {'id': 1, 'totalScore': 1000}, 'schoolClicksLastSecond': 0, 'libraryBonus': False, 'criticalIndex': [], 'damageRateIndex': []}
    elif path in ('/attacks', '/assists'):
        count = route.request.post_data_json['clickCount']
        data = {'acceptedClicks': count, 'damage': count, 'assistScore': count, 'multiplier': 1, 'isRival': False, 'targetUniversity': {'id': 5, 'name': '서울대학교', 'totalScore': 1000, 'rank': 1}, 'myAttackScore': count, 'myContribScore': 1000, 'criticalIndex': [], 'damageRateIndex': []}
    elif path == '/universities/5/activity':
        data = {}
    else:
        return nav.fixture(route)
    route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': data})


def watch(page, selector):
    page.evaluate('''selector => { window.tapCount=0; const frame=document.querySelector(selector);
      new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes)
        if(n.nodeType===1 && n.matches('.animate-float-number') && /^[+-]\\d/.test(n.textContent.trim())) window.tapCount++;
      }).observe(frame, {childList:true,subtree:true}); }''', selector)


def touch(cdp, box, count):
    points = [{'x': box['x'] + box['width'] * .4 + i * 18, 'y': box['y'] + box['height'] * .5, 'id': i} for i in range(count)]
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': points})
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})


def check(page, label, expected, action):
    before = page.evaluate('window.tapCount')
    action()
    page.wait_for_timeout(200)
    actual = page.evaluate('window.tapCount') - before
    assert actual == expected, f'{label}: expected {expected}, got {actual}'
    print(f'PASS {label}: {actual}', flush=True)
    page.wait_for_timeout(850)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path='/usr/bin/chromium')
    page = browser.new_page(viewport={'width': 393, 'height': 844}, has_touch=True, is_mobile=True, reduced_motion='reduce')
    page.route('**/api/v1/**', fixture)
    page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
    frame = page.locator('[data-my-campus]')
    frame.wait_for()
    assert frame.evaluate("e => getComputedStyle(e).touchAction") == 'none'
    watch(page, '[data-my-campus]')
    cdp = page.context.new_cdp_session(page)
    box = frame.bounding_box()
    assert box is not None
    campus_box = box
    for count in (1, 3, 4):
        check(page, f'campus {count} fingers', min(count, 3), lambda count=count: touch(cdp, campus_box, count))
    check(page, 'campus mouse', 1, lambda: page.mouse.click(campus_box['x'] + campus_box['width'] / 2, campus_box['y'] + campus_box['height'] / 2))
    frame.focus()
    check(page, 'campus Enter', 1, lambda: page.keyboard.press('Enter'))
    check(page, 'campus sign', 0, lambda: page.get_by_role('button', name='우리 학교 방명록 보기').tap())
    page.keyboard.press('Escape')
    nav.tab(page, '지도')
    page.get_by_role('textbox', name='학교 검색').fill('서울대학교')
    page.get_by_role('list', name='학교 목록').get_by_text('서울대학교', exact=True).tap()
    page.get_by_role('button', name='선택한 학교 서울대학교 메뉴').tap()
    page.get_by_role('region', name='서울대학교 학교 메뉴').get_by_role('button', name='캠퍼스 방문').tap()
    action = page.locator('[data-visit-action]')
    expect(action).to_be_enabled()
    assert action.evaluate("e => getComputedStyle(e).touchAction") == 'none'
    watch(page, '[data-visit-frame]')
    box = action.bounding_box()
    assert box is not None
    visit_box = box
    for count in (1, 3, 4):
        check(page, f'visit attack {count} fingers', min(count, 3), lambda count=count: touch(cdp, visit_box, count))
    small = browser.new_page(viewport={'width': 320, 'height': 568}, has_touch=True, is_mobile=True, reduced_motion='reduce')
    small.route('**/api/v1/**', fixture)
    small.goto('http://127.0.0.1:3320/', wait_until='networkidle')
    small.locator('[data-my-campus]').wait_for()
    small_cdp = small.context.new_cdp_session(small)
    small_box = small.locator('[data-my-campus]').bounding_box()
    assert small_box is not None
    def drag(x, y):
        small_cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y, 'id': 1}]})
        for step in range(1, 11):
            small_cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y - step * 12, 'id': 1}]})
            small.wait_for_timeout(30)
        small_cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        small.wait_for_timeout(400)
    def scroll_positions():
        return small.evaluate("() => [...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)).map(e => ({tag:e.tagName, cls:e.className, top:e.scrollTop, range:e.scrollHeight-e.clientHeight}))")
    before = scroll_positions()
    main_box = small.locator('main').bounding_box()
    assert main_box is not None
    print(f'OBSERVE 320x568 frame={small_box} main={main_box}', flush=True)
    drag(160, small_box['y'] - 8)
    outside = scroll_positions()
    small.evaluate("() => document.querySelectorAll('*').forEach(e => { if (e.scrollHeight > e.clientHeight) e.scrollTop=0; })")
    drag(small_box['x'] + small_box['width'] / 2, small_box['y'] + small_box['height'] * .65)
    inside = scroll_positions()
    print(f'OBSERVE 320x568 scroll positions before={before}, outside={outside}, campus={inside}', flush=True)
    browser.close()
