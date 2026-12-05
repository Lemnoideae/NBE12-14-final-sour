"""Campus-wide transition regression against Vite API mode with fixed responses.

Run: .venv/bin/python frontend/tests/e2e/campus-wide-transition.py
"""
import importlib.util
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

spec = importlib.util.spec_from_file_location('nav', Path(__file__).with_name('bottom-nav-fixed.py'))
assert spec is not None and spec.loader is not None
nav = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nav)

PROPERTIES = {'grid-template-rows', 'opacity', 'translate'}
MY = {'campus-profile', 'campus-hud', 'campus-bubble', 'campus-chat'}
VISIT = MY - {'campus-chat'}


def transitions(page):
    page.wait_for_timeout(30)
    return page.evaluate("""() => {
      const out = {};
      for (const animation of document.getAnimations()) {
        if (!(animation instanceof CSSTransition)) continue;
        const wrapper = animation.effect?.target?.closest('.campus-collapse');
        if (!wrapper) continue;
        (out[wrapper.id || '(no id)'] ??= []).push(animation.transitionProperty);
      }
      return out;
    }""")


def expect_button(page, motion, areas, label):
    actual = transitions(page)
    expected = {area: sorted(PROPERTIES) for area in areas} if motion == 'no-preference' else {}
    actual = {area: sorted(properties) for area, properties in actual.items()}
    print(json.dumps({'motion': motion, 'action': label, 'actual': actual, 'expected': expected}, ensure_ascii=False), flush=True)
    assert actual == expected, (label, actual, expected)


def expect_instant(page, motion, label):
    actual = transitions(page)
    print(json.dumps({'motion': motion, 'action': label, 'actual': actual}, ensure_ascii=False), flush=True)
    assert actual == {}, (label, actual)


def visit(page):
    nav.tab(page, '지도')
    pin = page.get_by_test_id('map-area').get_by_role('button', name='서울대학교 전국', exact=False)
    if pin.is_visible():
        pin.tap()
    else:
        page.get_by_role('textbox', name='학교 검색').fill('서울대학교')
        page.get_by_role('list', name='학교 목록').get_by_text('서울대학교', exact=True).tap()
    page.get_by_role('region', name='서울대학교 학교 메뉴').get_by_role('button', name='캠퍼스 방문').tap()
    expect(page.get_by_test_id('visit-tag')).to_be_visible()


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium')
    for motion in ('no-preference', 'reduce'):
        page = browser.new_page(viewport={'width': 393, 'height': 660}, has_touch=True, is_mobile=True, reduced_motion=motion)
        page.route('**/api/v1/**', nav.fixture)
        page.route('**/api/v1/map/universities', lambda route: route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': [{'rank': 1, 'universityId': 5, 'name': '서울대학교', 'logoUrl': None, 'totalScore': 1000, 'latitude': None, 'longitude': None}]}))
        page.goto('http://127.0.0.1:3320/', wait_until='networkidle')
        expect_instant(page, motion, 'mount')
        page.get_by_role('button', name='넓게 보기').tap()
        expect_button(page, motion, MY, 'my-expand')
        page.wait_for_timeout(400)
        nav.tab(page, '순위')
        expect_instant(page, motion, 'my-leave')
        page.wait_for_timeout(400)
        nav.tab(page, '캠퍼스')
        expect_instant(page, motion, 'my-return')
        page.wait_for_timeout(400)
        page.reload(wait_until='networkidle')
        expect_instant(page, motion, 'saved-restore')
        page.get_by_role('button', name='원래대로').tap()
        expect_button(page, motion, MY, 'my-restore')
        page.wait_for_timeout(400)
        visit(page)
        page.get_by_role('button', name='넓게 보기').tap()
        expect_button(page, motion, VISIT, 'visit-expand')
        page.wait_for_timeout(400)
        nav.tab(page, '순위')
        expect_instant(page, motion, 'visit-leave')
        page.wait_for_timeout(400)
        visit(page)
        expect_instant(page, motion, 'visit-return')
        page.wait_for_timeout(400)
        page.get_by_role('button', name='원래대로').tap()
        expect_button(page, motion, VISIT, 'visit-restore')
        page.close()
    browser.close()
