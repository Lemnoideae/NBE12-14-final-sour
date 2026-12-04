"""Measure purchase confirmation stability during delayed effect responses."""
import argparse
import importlib.util
import json
import tempfile
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[3]
spec = importlib.util.spec_from_file_location('art', ROOT / 'frontend/tests/e2e/campus-item-art.py')
assert spec is not None and spec.loader is not None
art = importlib.util.module_from_spec(spec)
spec.loader.exec_module(art)
EFFECT = {'itemId': 711, 'name': '아메리카노', 'multiplier': 1.5,
          'expiredAt': '2030-01-01T12:00:00+09:00', 'remainingSeconds': 600}


def run(browser, url, width, out):
    desktop = width == 1440
    page = browser.new_page(viewport={'width': width, 'height': 900 if desktop else 844},
                            has_touch=not desktop, reduced_motion='reduce')
    try:
        art.serve(page, 3, 1000)
        page.add_init_script('''(() => {
          window.effectReads = 0;
          const original = window.fetch;
          window.fetch = function(input, init) {
            const url = typeof input === 'string' ? input : input.url;
            if (url.includes('/items/me/active')) window.effectReads++;
            return original.call(this, input, init);
          };
        })()''')

        def active(route):
            time.sleep(.35)
            route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': EFFECT})

        page.route('**/api/v1/items/me/active', active)
        page.goto(url, wait_until='networkidle')
        page.get_by_role('button', name='상점', exact=True).click()
        shop = page.get_by_role('dialog', name='캠퍼스 잡화점')
        panel = shop.get_by_role('region', name='적용 중인 아이템')
        expect(panel.get_by_text('아메리카노 · 서버 배율', exact=False)).to_be_visible()
        shop.get_by_role('button', name='아메리카노 구매 선택').click()
        dialog = page.get_by_role('dialog', name='구매 확인 · 아메리카노')
        button = dialog.get_by_role('button', name='250점 구매 및 사용')
        expect(button).to_be_enabled()
        expect(panel.get_by_text('구매 확인 중 갱신 멈춤')).to_have_count(0)
        page.screenshot(path=str(out / f'pi-{width}-confirm.png'))
        measurements = dialog.evaluate('''async dialog => {
          const before = window.effectReads, start = performance.now(), samples = [];
          for (let tick = 0; tick < 240; tick++) {
            await new Promise(r => setTimeout(r, Math.max(0, start + tick * 25 - performance.now())));
            const button = [...dialog.querySelectorAll('button')].find(b => b.textContent.includes('구매 및 사용'));
            samples.push({disabled: button.disabled,
              reason: dialog.textContent.includes('적용 효과를 확인한 뒤 구매할 수 있습니다.')});
          }
          await new Promise(r => setTimeout(r, Math.max(0, start + 6000 - performance.now())));
          return {samples, reads: window.effectReads - before};
        }''')
        disabled = sum(sample['disabled'] for sample in measurements['samples'])
        reason = sum(sample['reason'] for sample in measurements['samples'])
        assert len(measurements['samples']) == 240 and disabled == 0 and reason == 0, measurements
        assert measurements['reads'] == 0, measurements
        # Supplemental diagnostic capture only: expose the obscured panel while keeping the dialog open.
        panel.evaluate("element => element.scrollIntoView({block: 'start'})")
        style = page.add_style_tag(content='.item-purchase-dialog { transform: translateY(210px); } .item-purchase-dialog::backdrop { background: rgba(26, 15, 5, 0.25); }')
        page.screenshot(path=str(out / f'pi-{width}-panel-diagnostic.png'))
        style.evaluate('element => element.remove()')
        before = page.evaluate('window.effectReads')
        page.keyboard.press('Escape')
        expect(dialog).to_have_count(0)
        page.wait_for_function('(before) => window.effectReads > before', arg=before, timeout=4000)
        resumed = page.evaluate('(before) => window.effectReads - before', before)
        print(json.dumps({'width': width, 'samples': 240, 'disabled': disabled, 'reason': reason,
                          'requests_during': measurements['reads'], 'requests_after_close': resumed}, ensure_ascii=False), flush=True)
    finally:
        page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    parser.add_argument('--out', type=Path)
    args = parser.parse_args()
    out = args.out if args.out is not None else Path(tempfile.mkdtemp(prefix='purchase-confirm-steady-'))
    out.mkdir(parents=True, exist_ok=True)
    print(f'Output directory: {out.resolve()}', flush=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path='/usr/bin/chromium')
        try:
            for width in (1440, 390):
                run(browser, args.url, width, out)
        finally:
            browser.close()
