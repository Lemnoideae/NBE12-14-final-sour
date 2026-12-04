"""Fixed-fixture match card layout and modal checks in Chromium."""
import importlib.util
import json
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

spec = importlib.util.spec_from_file_location('nav', Path(__file__).with_name('bottom-nav-fixed.py'))
assert spec and spec.loader
nav = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nav)
out = Path('.agents/agent-workflow/frontend-polish-261204/step8/pi-shots')
out.mkdir(parents=True, exist_ok=True)
alliance = {'id': 25, 'name': '우리연합', 'status': 'ACTIVE', 'durationHours': 24,
            'expiredAt': '2099-01-01T00:00:00Z', 'totalScore': 0, 'memberCount': 2}


def match(mid):
    return {'id': mid, 'allianceAId': 26 if mid == 31 else 25, 'allianceBId': 25 if mid == 31 else 26,
            'winnerAllianceId': None, 'status': 'FINISHED' if mid == 33 else 'REQUESTED', 'durationHours': 3,
            'requestExpiredAt': '2099-01-01T00:00:00Z', 'scheduledStartAt': None,
            'startedAt': None, 'endedAt': None, 'aScore': 0, 'bScore': 0}


def check(page, card, state, width):
    names = ['수락', '거절'] if state == 'B' else ['신청 취소'] if state == 'A' else []
    rows = []
    right = 0.0
    for labels in ([names] if names else []) + [['새로고침', '상세 닫기' if state == 'history' else '이 대결 잊기']]:
        buttons = [card.get_by_role('button', name=name, exact=True) for name in labels]
        boxes = [button.bounding_box() for button in buttons]
        assert all(boxes)
        r = card.bounding_box()
        assert r
        padding = card.evaluate("el => parseFloat(getComputedStyle(el).paddingRight) + parseFloat(getComputedStyle(el).borderRightWidth)")
        right = r['x'] + r['width'] - padding
        assert abs(right - (boxes[-1]['x'] + boxes[-1]['width'])) <= 2, (state, right, boxes)
        rows.append(boxes)
    if state == 'B':
        for top, bottom in zip(rows[0], rows[1], strict=True):
            assert abs(top['width'] - bottom['width']) <= 1 and abs(top['x'] - bottom['x']) <= 1, rows
    if state == 'A':
        assert abs(rows[0][0]['width'] - (rows[1][0]['width'] + rows[1][1]['width'] + rows[1][1]['x'] - (rows[1][0]['x'] + rows[1][0]['width']))) <= 1, rows
    print(json.dumps({'viewport': page.viewport_size, 'state': state, 'contentRight': right, 'rows': rows}, ensure_ascii=False), flush=True)
    card.scroll_into_view_if_needed()
    if width == 375:
        page.screenshot(path=str(out / f'{state}-card.png'))


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium')
    for width, height in [(375, 667), (393, 660), (1280, 800)]:
        patches = []
        def fixture(route, request, patches=patches):
            u = urlsplit(route.request.url)
            path = u.path.removeprefix('/api/v1')
            q = parse_qs(u.query)
            method = route.request.method
            if method == 'PATCH':
                patches.append(path)
                data = {**match(int(path.split('/')[-2])), 'status': 'CANCELED'}
            elif path == '/alliances/me':
                data = alliance
            elif path == '/alliances':
                data = {'items': [alliance], 'nextCursor': None}
            elif path == '/alliances/25/universities':
                data = []
            elif path == '/alliances/26':
                data = {**alliance, 'id': 26, 'name': '상대연합'}
            elif path == '/alliances/25/matches':
                status, direction = q.get('status', [''])[0], q.get('direction', [''])[0]
                mid = 33 if status == 'FINISHED' else 31 if status == 'REQUESTED' and direction == 'INCOMING' else 32 if status == 'REQUESTED' and direction == 'OUTGOING' else 0
                row = {**match(mid), 'opponent': {'id': 26, 'name': '상대연합'}, 'direction': direction or 'OUTGOING', 'myScore': 0, 'opponentScore': 0, 'result': None}
                data = {'items': [row] if mid else [], 'nextCursor': None}
            elif path.startswith('/alliances/matches/'):
                data = match(int(path.split('/')[-1]))
            else:
                return nav.fixture(route)
            route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': data})
        page = browser.new_page(viewport={'width': width, 'height': height}, reduced_motion='reduce')
        page.route('**/api/v1/**', fixture)
        page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
        if width < 600:
            page.get_by_role('button', name='연합·대결').click()
        else:
            page.get_by_role('complementary', name='전국 경쟁 패널').get_by_role('tab', name='연합 대결').click()
        page.get_by_role('tablist', name='연합 메뉴').get_by_role('tab', name='대결', exact=True).click()
        menu = page.get_by_role('tablist', name='대결 메뉴')
        menu.get_by_role('tab', name='신청 현황').click()
        for mid, state, label in [(31, 'B', '수락'), (32, 'A', '신청 취소')]:
            page.get_by_role('button', name=f'상대연합 대결 #{mid} 상세 보기').click()
            card = page.get_by_role('article', name=f'대결 #{mid}')
            expect(card.get_by_role('button', name=label, exact=True)).to_be_visible()
            check(page, card, state, width)
            opener = card.get_by_role('button', name=label, exact=True)
            opener.click()
            dialog = page.get_by_role('dialog', name=f'대결 {label} 확인')
            expect(dialog.get_by_role('button', name='취소', exact=True)).to_be_focused()
            if width == 375 and state == 'B':
                page.screenshot(path=str(out / 'modal.png'))
            page.keyboard.press('Escape')
            expect(dialog).to_be_hidden()
            expect(opener).to_be_focused()
            opener.click()
            dialog.get_by_role('button', name=f'대결 {label}', exact=True).click()
            expect(page.get_by_role('dialog', name=f'대결 {label} 확인')).to_have_count(0)
            assert patches[-1] == f'/alliances/matches/{mid}/{"accept" if state == "B" else "cancel"}', patches
            assert len(patches) == (1 if state == 'B' else 2), patches
            expect(card.get_by_role('heading', name=f'대결 #{mid}')).to_be_focused()
        menu.get_by_role('tab', name='이력').click()
        page.get_by_role('button', name='우리연합 종료 대결 보기').click()
        page.get_by_role('button', name='상대연합 대결 #33 상세 보기').click()
        card = page.get_by_role('article', name='대결 #33')
        expect(card.get_by_role('button', name='상세 닫기')).to_be_visible()
        check(page, card, 'history', width)
        print(f'PASS {width}x{height}: focus, escape, patches={patches}', flush=True)
        page.close()
    browser.close()
