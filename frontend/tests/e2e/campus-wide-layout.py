"""Mobile campus-wide layout and input regression; run with API Vite on port 3320."""
import importlib.util
import json
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(os.environ.get('CAMPUS_LAYOUT_SHOTS', ROOT / '.agents/agent-workflow/frontend-polish-261204/step2/pi-shots-2'))
OUT.mkdir(parents=True, exist_ok=True)
spec = importlib.util.spec_from_file_location('nav', Path(__file__).with_name('bottom-nav-fixed.py'))
assert spec and spec.loader
nav = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nav)


def fixture(actions, active_match=False):
    match = {'id': 31, 'allianceAId': 25, 'allianceBId': 26, 'winnerAllianceId': None, 'status': 'IN_PROGRESS', 'durationHours': 3,
             'requestExpiredAt': '2099-01-01T00:00:00Z', 'scheduledStartAt': None, 'startedAt': '2026-01-01T00:00:00Z', 'endedAt': '2099-01-01T00:00:00Z', 'aScore': 12340, 'bScore': 9870}
    def handle(route):
        path = urlsplit(route.request.url).path.removeprefix('/api/v1')
        if path in ('/clicks', '/attacks', '/assists'):
            actions.append(path)
            route.fulfill(status=400, json={'code': 'BAD_REQUEST', 'message': 'unexpected action'})
        elif active_match and path == '/alliances/me':
            route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': {'id': 25, 'name': '우리 연합', 'status': 'IN_MATCH', 'durationHours': 24, 'expiredAt': '2099-01-01T00:00:00Z', 'totalScore': 0}})
        elif active_match and path == '/alliances/25/matches':
            item = {**match, 'opponent': {'id': 26, 'name': '상대 연합'}, 'direction': 'OUTGOING', 'myScore': None, 'opponentScore': None, 'result': None}
            route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': {'items': [item], 'nextCursor': None}})
        elif active_match and path == '/alliances/matches/31':
            route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': match})
        elif active_match and path == '/alliances/25/universities':
            route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': []})
        elif path == '/map/universities':
            route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': [{'rank': 1, 'universityId': 5, 'name': '서울대학교', 'logoUrl': None, 'totalScore': 1000, 'latitude': None, 'longitude': None}]})
        else:
            nav.fixture(route)
    return handle


def measure(page, state):
    return page.evaluate("""state => {
      const frame = document.querySelector('[data-campus-stage]');
      const board = frame.querySelector('.game-campus-guestbook-btn');
      const button = frame.querySelector('button[aria-label="넓게 보기"],button[aria-label="원래대로"]');
      const nav = frame.querySelector('[data-testid=visit-nav-buttons]');
      const navButtons = nav ? [...nav.querySelectorAll('button')] : [];
      const gauge = frame.querySelector('[data-testid=campus-cps-body]');
      const bubble = document.querySelector('#campus-bubble .rpg-speech-bubble');
      const hud = document.querySelector('.campus-compact-hud');
      const labels = [...frame.querySelectorAll('.game-campus-label')];
      const rect = e => { if (!e) return null; let r=e.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height,left:r.left,right:r.right,top:r.top,bottom:r.bottom}; };
      const overlap = (a,b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const f=rect(frame), b=rect(board), a=rect(button), n=rect(nav), g=rect(gauge), q=rect(bubble), h=rect(hud);
      const score=hud?.querySelector('.game-campus-score'), rank=hud?.querySelector('.campus-compact-rank');
      const sr=rect(score), rr=rank && getComputedStyle(rank).display !== 'none' ? rect(rank) : null;
      const name=hud?.querySelector('[title]');
      const hit=e => { const r=rect(e); const p=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2); return p===e || e.contains(p); };
      const controls = [button, ...navButtons, board].filter(Boolean);
      const collisions = [];
      for (let i=0;i<controls.length;i++) {
        for (const other of [...controls.slice(i+1), ...labels]) {
          if (overlap(rect(controls[i]),rect(other))) collisions.push([controls[i].getAttribute('aria-label'), other.getAttribute('aria-label') || other.className]);
        }
      }
      if (g) {
        for (const other of [...controls, ...labels]) {
          if (overlap(g, rect(other))) collisions.push(['campus-cps-body', other.getAttribute('aria-label') || other.className]);
        }
      }
      return {state, frame:f, board:b, button:a, nav:n, gauge:g, navButtons:navButtons.map(rect), labels:labels.map(rect), collisions,
        inside:!!a && a.left>=f.left && a.right<=f.right && a.top>=f.top && a.bottom<=f.bottom,
        gaugeInside:!g || (g.left>=f.left && g.right<=f.right && g.top>=f.top && g.bottom<=f.bottom),
        hits:controls.map(e => ({name:e.getAttribute('aria-label'), hit:hit(e)})),
        mirrorDiff:a && Math.abs((f.right-a.right)-(b.left-f.left)), bottomDiff:a && Math.abs(a.bottom-b.bottom),
        navBottomDiff:n && Math.abs(n.bottom-b.bottom), alignDiff:a && n && Math.abs(a.right-n.right),
        navGap:a && n && n.top-a.bottom, navFrameBottom:n && f.bottom-n.bottom,
        bubbleCenterDiff:q && Math.abs((q.left+q.right-f.left-f.right)/2), hud:h, score:sr, rank:rr,
        rightGap:h && (h.right-(rr || sr).right), scoreFits:score && score.scrollWidth<=score.clientWidth,
        nameFits:name && {scrollWidth:name.scrollWidth,clientWidth:name.clientWidth, overflow:getComputedStyle(name).overflow, textOverflow:getComputedStyle(name).textOverflow, whiteSpace:getComputedStyle(name).whiteSpace},
        rankFits:rank && (!rr || rank.scrollWidth<=rank.clientWidth)};
    }""", state)


def check(data, wide):
    assert all(hit['hit'] for hit in data['hits']), data
    assert not data['collisions'], data
    assert data['gaugeInside'], data
    if data['button']:
        assert data['inside'], data
        assert abs(data['button']['width'] - 44) <= 1 and abs(data['button']['height'] - 44) <= 1, data
        if data['nav']:
            assert data['alignDiff'] <= 2 and data['navGap'] >= 0, data
        else:
            assert data['mirrorDiff'] <= 4 and data['bottomDiff'] <= 4, data
    if data['nav']:
        assert data['navBottomDiff'] <= 4, data
        assert all(r['height'] >= 44 for r in data['navButtons']), data
    if not wide:
        assert data['bubbleCenterDiff'] <= 4, data
    else:
        assert data['scoreFits'] and data['rankFits'] and data['rightGap'] <= 12, data
        assert data['nameFits']['overflow'] == 'hidden' and data['nameFits']['textOverflow'] == 'ellipsis' and data['nameFits']['whiteSpace'] == 'nowrap', data


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium')
    for width, height in ((320, 568), (375, 667), (393, 660), (390, 844)):
        for visit in (False, True):
            actions = []
            page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=True, is_mobile=True, reduced_motion='reduce')
            page.route('**/api/v1/**', fixture(actions))
            page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
            if visit:
                nav.open_route(page, '방문')
            page.wait_for_timeout(400)
            kind = 'visit' if visit else 'mine'
            before = measure(page, 'normal')
            print(json.dumps({'viewport': [width, height], 'screen': kind, **before}, ensure_ascii=False), flush=True)
            page.screenshot(path=str(OUT / f'{width}-{kind}-normal.png'))
            check(before, False)
            button = page.get_by_role('button', name='넓게 보기')
            max_height = (before['frame']['width'] - 8) * 392 / 358 + 8
            assert button.is_visible() == (max_height - before['frame']['height'] >= 24), (width, kind, max_height, before)
            if button.is_visible():
                button.tap()
                expect(page.get_by_role('button', name='원래대로')).to_be_focused()
                page.wait_for_timeout(400)
                after = measure(page, 'wide')
                print(json.dumps({'viewport': [width, height], 'screen': kind, **after}, ensure_ascii=False), flush=True)
                page.screenshot(path=str(OUT / f'{width}-{kind}-wide.png'))
                check(after, True)
                if visit:
                    assert abs(before['navFrameBottom'] - after['navFrameBottom']) <= 1, (before, after)
                page.get_by_role('button', name='원래대로').tap()
                page.wait_for_timeout(1200)
                assert not actions, actions
            page.close()
            if visit:
                for name in ('지도로 돌아가기', '내 학교로 돌아가기'):
                    actions = []
                    page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=True, is_mobile=True, reduced_motion='reduce')
                    page.route('**/api/v1/**', fixture(actions))
                    page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
                    nav.open_route(page, '방문')
                    page.get_by_test_id('visit-nav-buttons').get_by_role('button', name=name).tap()
                    page.wait_for_timeout(1200)
                    assert not actions, (name, actions)
                    print(json.dumps({'viewport': [width, height], 'screen': 'visit', 'tap': name, 'actions': actions}, ensure_ascii=False), flush=True)
                    page.close()
    actions = []
    page = browser.new_page(viewport={'width': 320, 'height': 568}, has_touch=True, is_mobile=True, reduced_motion='reduce')
    page.route('**/api/v1/**', fixture(actions, active_match=True))
    page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
    expect(page.get_by_test_id('match-score-band')).to_be_visible()
    page.wait_for_timeout(400)
    data = measure(page, 'normal-match')
    print(json.dumps({'viewport': [320, 568], 'screen': 'mine-match', **data}, ensure_ascii=False), flush=True)
    page.screenshot(path=str(OUT / '320-mine-match-normal.png'))
    check(data, False)
    page.get_by_role('button', name='넓게 보기').tap()
    page.wait_for_timeout(400)
    wide = measure(page, 'wide-match')
    print(json.dumps({'viewport': [320, 568], 'screen': 'mine-match', **wide}, ensure_ascii=False), flush=True)
    page.screenshot(path=str(OUT / '320-mine-match-wide.png'))
    check(wide, True)
    page.get_by_role('button', name='원래대로').tap()
    page.wait_for_timeout(1200)
    assert not actions, actions
    page.close()
    browser.close()
