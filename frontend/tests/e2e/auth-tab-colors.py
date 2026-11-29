"""Guest authentication tab color and keyboard regression, with signed-out fixed API responses.

Usage: .venv/bin/python frontend/tests/e2e/auth-tab-colors.py URL --out PATH
"""
import argparse
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

LOGIN_SELECTED = ('rgb(250, 204, 21)', 'rgb(38, 22, 8)')
LOGIN_IDLE = ('rgb(254, 243, 199)', 'rgb(38, 22, 8)')
SIGNUP_SELECTED = ('rgb(21, 128, 61)', 'rgb(255, 255, 255)')
SIGNUP_IDLE = ('rgb(220, 252, 231)', 'rgb(20, 83, 45)')


def fixture(route):
    path = urlsplit(route.request.url).path.removeprefix('/api/v1')
    if path == '/auth/reissue':
        route.fulfill(status=401, json={'code': 'AUTH_INVALID_REFRESH_TOKEN', 'message': '로그인이 만료되었습니다.', 'data': None})
    elif path == '/rankings/universities':
        route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': {'items': [], 'page': 0, 'size': 10,
                                                                       'totalCount': 0, 'hasNext': False, 'myUniversity': None}})
    else:
        route.fulfill(status=404, json={'code': 'NOT_FOUND', 'message': '고정 응답 없음', 'data': None})


def style(tab):
    return tab.evaluate('''el => {
      const s=getComputedStyle(el), u=getComputedStyle(el, '::before');
      return {bg:s.backgroundColor, fg:s.color, outline:s.outlineColor, outlineStyle:s.outlineStyle,
        outlineWidth:s.outlineWidth, outlineOffset:s.outlineOffset, underline:u.borderBottomWidth,
        underlineColor:u.borderBottomColor, underlineStyle:u.borderBottomStyle};
    }''')


def check_colors(tab, expected):
    s = style(tab)
    assert (s['bg'], s['fg']) == expected, s
    return s


def verify(browser, url, width, out):
    page = browser.new_page(viewport={'width': width, 'height': 900 if width == 1280 else 844},
                            is_mobile=width < 500, has_touch=width < 500, reduced_motion='reduce')
    try:
        page.route('**/api/v1/**', fixture)
        page.goto(url, wait_until='networkidle')
        login = page.get_by_role('tab', name='로그인', exact=True)
        signup = page.get_by_role('tab', name='회원가입', exact=True)
        expect(page.get_by_role('heading', name='대대대', level=1)).to_be_focused()
        expect(login).to_have_attribute('aria-selected', 'true')
        expect(signup).to_have_attribute('aria-selected', 'false')
        errors = []
        def verify_state(label, tab, expected):
            s = style(tab)
            print(f'COLOR {width} {label} {s}', flush=True)
            try:
                check_colors(tab, expected)
            except AssertionError as exc:
                errors.append(f'{label}: {exc}')
        verify_state('login selected', login, LOGIN_SELECTED)
        verify_state('signup idle', signup, SIGNUP_IDLE)
        page.keyboard.press('Tab')
        expect(login).to_be_focused()
        page.screenshot(path=str(out / f'pi-{width}-login-focus.png'))
        focus = style(login)
        assert (focus['outlineStyle'], focus['outlineWidth'], focus['outlineOffset']) == ('solid', '2px', '3px'), focus
        page.keyboard.press('ArrowRight')
        expect(signup).to_be_focused()
        expect(signup).to_have_attribute('aria-selected', 'true')
        expect(login).to_have_attribute('aria-selected', 'false')
        page.screenshot(path=str(out / f'pi-{width}-signup-focus.png'))
        verify_state('signup selected', signup, SIGNUP_SELECTED)
        verify_state('login idle', login, LOGIN_IDLE)
        s = style(signup)
        assert (s['underline'], s['underlineStyle']) == ('3px', 'solid'), s
        assert s['underlineColor'] == s['fg'], s
        assert (s['outlineStyle'], s['outlineWidth'], s['outlineOffset']) == ('solid', '2px', '3px'), s
        page.keyboard.press('ArrowLeft')
        expect(login).to_be_focused()
        expect(login).to_have_attribute('aria-selected', 'true')
        assert style(login)['underline'] == '3px'
        # Existing tabs have no hover/active color override: both states preserve the selected palette.
        login.hover()
        verify_state('login hover', login, LOGIN_SELECTED)
        page.mouse.down()
        verify_state('login active', login, LOGIN_SELECTED)
        page.mouse.up()
        print(f'BACKGROUND {width} hero={page.locator(".guest-hero").evaluate("e => getComputedStyle(e).backgroundColor")} focus={focus["outline"]}', flush=True)
        assert not errors, '; '.join(errors)
        print(f'PASS {width} tab colors, underline, keyboard and hover/active', flush=True)
    finally:
        page.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('url')
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    failures = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/chromium')
        for width in (1280, 390):
            try:
                verify(browser, args.url, width, args.out)
            except AssertionError as exc:
                print(f'FAIL {width}: {exc}', flush=True)
                failures.append(width)
        browser.close()
    print(f'FAILURES {failures}', flush=True)
    if failures:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
