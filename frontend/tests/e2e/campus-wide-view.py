import importlib.util
import json
import os
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(os.environ.get('CAMPUS_WIDE_SHOTS', ROOT / '.agents/agent-workflow/campus-wide-view-261202/step2/pi-shots'))
OUT.mkdir(parents=True, exist_ok=True)
spec = importlib.util.spec_from_file_location('nav', Path(__file__).with_name('bottom-nav-fixed.py'))
assert spec is not None and spec.loader is not None
nav = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nav)
end = (datetime.now(UTC) + timedelta(hours=2)).isoformat()
mine = {'id': 25, 'name': '우리연합', 'status': 'IN_MATCH', 'durationHours': 24, 'expiredAt': '2099-01-01T00:00:00Z', 'totalScore': 0}
match = {'id': 31, 'allianceAId': 25, 'allianceBId': 26, 'winnerAllianceId': None, 'status': 'IN_PROGRESS', 'durationHours': 3, 'requestExpiredAt': '2099-01-01T00:00:00Z', 'scheduledStartAt': None, 'startedAt': '2026-01-01T00:00:00Z', 'endedAt': end, 'aScore': 12340, 'bScore': 9870}
item = {**match, 'opponent': {'id': 26, 'name': '상대연합'}, 'direction': 'OUTGOING', 'myScore': None, 'opponentScore': None, 'result': None}

def fixture(active, clicks, fail_click=False):
    def handle(route):
        path = urlsplit(route.request.url).path.removeprefix('/api/v1')
        if path == '/clicks' and fail_click:
            route.fulfill(status=400, json={'code': 'BAD_REQUEST', 'message': 'test error'})
            return
        if path == '/clicks':
            count = route.request.post_data_json['clickCount']
            clicks.append(count)
            data = {'acceptedClicks': count, 'earnedScore': count, 'multiplier': 1, 'myContribScore': 1001,
                    'university': {'id': 8, 'totalScore': 1, 'rank': 1, 'logoUrl': ''},
                    'department': {'id': 1, 'totalScore': 1}, 'schoolClicksLastSecond': 1,
                    'libraryBonus': False, 'criticalIndex': [], 'damageRateIndex': []}
        elif path == '/map/universities':
            data = [{'rank': 1, 'universityId': 5, 'name': '서울대학교', 'logoUrl': None,
                     'totalScore': 1000, 'latitude': None, 'longitude': None}]
        elif path == '/alliances/me':
            data = mine if active else None
        elif path == '/alliances/25/matches':
            data = {'items': [item], 'nextCursor': None}
        elif path == '/alliances/matches/31':
            data = match
        elif path == '/alliances/25/universities':
            data = []
        else:
            return nav.fixture(route)
        route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': data})
    return handle

def dimensions(page):
    return page.locator('[data-my-campus]').evaluate('e => { const r=e.getBoundingClientRect(); return {height:r.height,width:r.width,max:(r.width-8)*392/358+8}; }')

def visit_fixture(ally, actions):
    def handle(route):
        path = urlsplit(route.request.url).path.removeprefix('/api/v1')
        if path in ('/attacks', '/assists'):
            count = route.request.post_data_json['clickCount']
            actions.append((path, count))
            data = {'acceptedClicks': count, 'damage': 1, 'assistScore': 1, 'multiplier': 1, 'isRival': False,
                    'targetUniversity': {'id': 5, 'name': '서울대학교', 'totalScore': 1000, 'rank': 1},
                    'myAttackScore': 1, 'myContribScore': 1000, 'criticalIndex': [], 'damageRateIndex': []}
        elif path == '/universities/5':
            data = {'id': 5, 'name': '서울대학교', 'logoUrl': None, 'totalScore': 1000, 'rank': 1, 'memberCount': 0,
                    'topDepartments': [], 'topContributors': [], 'isMyUniversity': False, 'isMyAlly': ally, 'rankChange': None}
        else:
            return fixture(False, [])(route)
        route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': data})
    return handle

def visit_dimensions(page):
    return page.locator('[data-visit-frame]').evaluate('e => { const r=e.getBoundingClientRect(); return {height:r.height,width:r.width,max:(r.width-8)*392/358+8}; }')

def open_collapsed_visit(page):
    nav.tab(page, '지도')
    page.get_by_role('textbox', name='학교 검색').fill('서울대학교')
    page.get_by_role('list', name='학교 목록').get_by_text('서울대학교', exact=True).tap()
    page.get_by_role('region', name='서울대학교 학교 메뉴').get_by_role('button', name='캠퍼스 방문').tap()
    expect(page.get_by_role('button', name='원래대로')).to_be_visible()

BASE_STYLES = {
    ('api', 393): {'minBlockSize': '48px', 'paddingTop': '0px', 'paddingRight': '8px', 'paddingBottom': '0px', 'paddingLeft': '8px', 'marginBlockEnd': '0px', 'flex': '0 0 auto'},
    ('api', 1440): {'minBlockSize': '48px', 'paddingTop': '0px', 'paddingRight': '12px', 'paddingBottom': '0px', 'paddingLeft': '12px', 'marginBlockEnd': '12px', 'flex': '0 1 auto'},
    ('mock', 393): {'minBlockSize': '48px', 'paddingTop': '0px', 'paddingRight': '8px', 'paddingBottom': '0px', 'paddingLeft': '8px', 'marginBlockEnd': '0px', 'flex': '0 1 auto'},
    ('mock', 1440): {'minBlockSize': '48px', 'paddingTop': '0px', 'paddingRight': '12px', 'paddingBottom': '0px', 'paddingLeft': '12px', 'marginBlockEnd': '12px', 'flex': '0 1 auto'},
}

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium')
    errors = []
    for mode, port in [('api', 3320), ('mock', 3322)]:
        for width, height in [(393, 660), (1440, 900)]:
            page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=width == 393, is_mobile=width == 393, reduced_motion='reduce')
            page.route('**/api/v1/**', fixture(False, []))
            page.goto(f'http://127.0.0.1:{port}/', wait_until='networkidle')
            style = page.locator('.game-top-bar').evaluate('''e => { const s=getComputedStyle(e); return Object.fromEntries(['minBlockSize','paddingTop','paddingRight','paddingBottom','paddingLeft','marginBlockEnd','flex'].map(k => [k,s[k]])); }''')
            if style != BASE_STYLES[(mode, width)]:
                errors.append(f'style {mode} {width}: {style} != {BASE_STYLES[(mode, width)]}')
            print(json.dumps({'mode': mode, 'width': width, 'style': style, 'baselineMatch': style == BASE_STYLES[(mode, width)]}, ensure_ascii=False), flush=True)
            if mode == 'api':
                page.locator('summary.game-profile-trigger').click()
                hit = page.locator('.game-profile-actions').evaluate('''e => { const r=e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left+r.width/2,r.top+Math.min(r.height-2,30))); }''')
                print(json.dumps({'width': width, 'profileMenuHit': hit}, ensure_ascii=False), flush=True)
                if not hit:
                    errors.append(f'profile menu clipped {width}')
                if width == 393:
                    page.get_by_role('button', name='넓게 보기').dispatch_event('click')
                    if page.locator('details.game-profile').evaluate('e => e.open'):
                        errors.append('profile menu remains open after collapse')
            page.close()
    assert not errors, errors
    motions: tuple[Literal['reduce', 'no-preference'], ...] = ('reduce', 'no-preference')
    for motion in motions:
        page = browser.new_page(viewport={'width': 393, 'height': 660}, has_touch=True, is_mobile=True, reduced_motion=motion)
        page.route('**/api/v1/**', fixture(False, []))
        page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
        page.get_by_role('button', name='넓게 보기').focus()
        page.keyboard.press('Enter')
        page.wait_for_timeout(600)
        page.keyboard.press('Enter')
        samples = []
        for elapsed in range(0, 1001, 50):
            page.wait_for_timeout(elapsed - (samples[-1][0] if samples else 0))
            samples.append((elapsed, page.evaluate("() => document.activeElement?.getAttribute('aria-controls')?.includes('campus-profile') && document.activeElement?.getAttribute('aria-label') === '넓게 보기'")))
        print(json.dumps({'motion': motion, 'focus': samples}, ensure_ascii=False), flush=True)
        assert all(value for _, value in samples), samples
        page.close()
    for width, height in [(320, 568), (360, 740), (393, 660), (390, 844)]:
        for active in [False, True]:
            page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=True, is_mobile=True, reduced_motion='reduce')
            clicks = []
            page.route('**/api/v1/**', fixture(active, clicks))
            page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
            if active:
                expect(page.get_by_test_id('match-score-band')).to_be_visible()
            page.wait_for_timeout(400)
            before = dimensions(page)
            button = page.get_by_role('button', name='넓게 보기')
            shown = button.is_visible()
            assert shown == (before['max'] - before['height'] >= 24), before
            page.screenshot(path=str(OUT / f'{width}-{int(active)}-before.png'))
            after = None
            if shown:
                target = button.evaluate("e => {const b=e.getBoundingClientRect(), p=e.parentElement.parentElement.getBoundingClientRect(); return {w:b.width,h:b.height,top:b.top,bottom:b.bottom,clipTop:p.top,clipBottom:p.bottom};}")
                assert target['w'] >= 44 and target['h'] >= 44 and target['top'] >= target['clipTop'] and target['bottom'] <= target['clipBottom'], target
                button.click()
                expect(page.get_by_role('button', name='원래대로')).to_be_focused()
                for area in ['campus-profile', 'campus-hud', 'campus-bubble']:
                    expect(page.locator('#' + area)).to_have_attribute('data-hidden', 'true')
                    assert page.locator('#' + area + ' > div').get_attribute('inert') is not None
                expect(page.locator('#campus-chat')).to_be_visible()
                assert page.locator('#campus-chat').get_attribute('data-hidden') is None
                assert page.locator('#campus-chat [inert]').count() == 0
                expect(page.get_by_test_id('clicker-summary-bar')).to_be_visible()
                expect(page.get_by_role('navigation', name='주요 메뉴')).to_be_visible()
                if active:
                    band = page.get_by_test_id('match-score-band')
                    expect(band).to_be_visible()
                    band_box = band.bounding_box()
                    for name in ['score-name-mine', 'score-percent-mine', 'match-score-mine', 'score-bar', 'match-score-opponent', 'score-percent-opponent', 'score-name-opponent']:
                        box = band.get_by_test_id(name).bounding_box()
                        assert band_box and box and box['x'] >= band_box['x'] and box['x'] + box['width'] <= band_box['x'] + band_box['width'], (width, name, band_box, box)
                page.wait_for_timeout(350)
                after = dimensions(page)
                page.screenshot(path=str(OUT / f'{width}-{int(active)}-after.png'))
                if width == 393:
                    # Persistent #campus-chat (~40px) + active match-score-band reach 387.7/412.0px (94.1%) on 393x660.
                    ratio = .93 if active else .95
                    assert after['height'] >= after['max'] * ratio, (before, after)
                with page.expect_response(lambda response: urlsplit(response.url).path.endswith('/clicks')):
                    page.locator('[data-my-campus]').click(position={'x': 120, 'y': 120})
                assert clicks == [1], clicks
                page.reload(wait_until='networkidle')
                expect(page.get_by_role('button', name='원래대로')).to_be_visible()
                nav.tab(page, '순위')
                expect(page.locator('#campus-profile')).to_have_attribute('data-hidden', 'false')
                nav.tab(page, '캠퍼스')
                expect(page.get_by_role('button', name='원래대로')).to_be_visible()
                page.get_by_role('button', name='원래대로').click()
                expect(page.get_by_role('button', name='넓게 보기')).to_be_focused()
            if width == 390:
                assert not shown, before
            print(json.dumps({'width': width, 'height': height, 'match': active, 'before': before, 'shown': shown, 'after': after}, ensure_ascii=False), flush=True)
            page.close()
    page = browser.new_page(viewport={'width': 393, 'height': 660}, has_touch=True, is_mobile=True, reduced_motion='reduce')
    page.route('**/api/v1/**', fixture(False, [], fail_click=True))
    page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
    page.get_by_role('button', name='넓게 보기').click()
    page.locator('[data-my-campus]').click(position={'x': 120, 'y': 120})
    expect(page.get_by_role('alert')).to_be_visible(timeout=10000)
    assert page.get_by_role('alert').evaluate("e => !e.closest('[inert]')")
    print('PASS alert remains visible outside inert regions', flush=True)
    page.close()
    for ally in (False, True):
        action_name = '지원' if ally else '공격'
        endpoint = '/assists' if ally else '/attacks'
        for width, height in [(320, 568), (393, 660), (360, 740), (390, 844)]:
            page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=True, is_mobile=True, reduced_motion='reduce')
            actions = []
            page.route('**/api/v1/**', visit_fixture(ally, actions))
            page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
            nav.open_route(page, '방문')
            button = page.get_by_role('button', name='넓게 보기')
            before = visit_dimensions(page)
            shown = button.is_visible()
            after = None
            page.screenshot(path=str(OUT / f'visit-{action_name}-{width}-before.png'))
            if width in (320, 393):
                assert shown, before
                button.tap()
                expect(page.get_by_role('button', name='원래대로')).to_be_focused()
                for area in ('campus-profile', 'campus-hud', 'campus-bubble'):
                    expect(page.locator('#' + area)).to_have_attribute('data-hidden', 'true')
                    assert page.locator('#' + area + ' > div').get_attribute('inert') is not None
                expect(page.get_by_test_id('visit-attack-bar')).to_have_count(1)  # no visible text, only the screen-reader status
                expect(page.get_by_test_id('visit-nav-buttons')).to_be_visible()
                expect(page.get_by_role('navigation', name='주요 메뉴')).to_be_visible()
                page.wait_for_timeout(350)
                after = visit_dimensions(page)
                page.screenshot(path=str(OUT / f'visit-{action_name}-{width}-after.png'))
                if width == 393:
                    assert after['height'] >= after['max'] * .95, (before, after)
                target = page.get_by_role('button', name=f'서울대학교 캠퍼스 {action_name}')
                with page.expect_response(lambda response, expected=endpoint: urlsplit(response.url).path.endswith(expected)):
                    target.tap(position={'x': 120, 'y': 120})
                assert actions == [(endpoint, 1)], actions
            else:
                assert not shown, before
            print(json.dumps({'visit': action_name, 'width': width, 'height': height, 'before': before, 'shown': shown, 'after': after}, ensure_ascii=False), flush=True)
            page.close()
        page = browser.new_page(viewport={'width': 393, 'height': 660}, has_touch=True, is_mobile=True, reduced_motion='no-preference')
        page.route('**/api/v1/**', visit_fixture(ally, []))
        page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
        page.get_by_role('button', name='넓게 보기').click()
        open_collapsed_visit(page)
        page.wait_for_timeout(600)
        page.get_by_role('button', name='원래대로').focus()
        page.keyboard.press('Enter')
        samples = []
        for elapsed in range(0, 1001, 50):
            page.wait_for_timeout(elapsed - (samples[-1][0] if samples else 0))
            samples.append((elapsed, page.evaluate("() => document.activeElement?.getAttribute('aria-controls')?.includes('campus-profile') && document.activeElement?.getAttribute('aria-label') === '넓게 보기'")))
        print(json.dumps({'visit': action_name, 'motion': 'no-preference', 'focus': samples}, ensure_ascii=False), flush=True)
        assert all(value for _, value in samples), samples
        page.close()
    browser.close()
