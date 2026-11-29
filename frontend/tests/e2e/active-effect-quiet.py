"""SCRUM-350 fixed-response browser regression; no backend account or data needed."""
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


def run(browser, url, width, view, out):
    desktop = width == 1440
    page = browser.new_page(viewport={'width': width, 'height': 900 if desktop else 844},
                            has_touch=not desktop, reduced_motion='reduce')
    art.serve(page, 3, 1000)
    hits = []

    def active(route):
        hits.append(time.monotonic())
        time.sleep(.35)
        route.fulfill(json={'code': 'SUCCESS', 'message': '', 'data': EFFECT})

    page.route('**/api/v1/items/me/active', active)
    page.goto(url, wait_until='networkidle')
    if view == 'stats':
        root = art.open_stats(page, desktop)
    else:
        page.get_by_role('button', name='상점', exact=True).click()
        root = page.get_by_role('dialog', name='캠퍼스 잡화점')
    panel = root.get_by_role('region', name='활성 효과 상세')
    row = panel.locator('p').filter(has_text='아메리카노 · 서버 배율').first
    expect(row).to_be_visible()
    image = row.locator('img[alt=""]')
    expect(image).to_have_count(1)
    assert image.evaluate('(i) => i.naturalWidth > 0 && i.getBoundingClientRect().width === 24 && i.getBoundingClientRect().height === 24')
    page.screenshot(path=str(out / f'pi-{width}-{view}.png'))
    # Sampling is in the browser, so the Python response handler's deliberate delay
    # cannot hide an intermediate DOM update from the 250 ms samples.
    samples = panel.evaluate('''async panel => {
      const start = performance.now(), samples = [];
      for (let tick = 0; tick < 48; tick++) {
        await new Promise(r => setTimeout(r, Math.max(0, start + tick * 250 - performance.now())));
        const row = [...panel.querySelectorAll('p')].find(p => p.textContent.includes('아메리카노 · 서버 배율'));
        samples.push({ms: Math.round(performance.now() - start), row: row?.textContent ?? null,
          checking: panel.textContent.includes('적용 효과를 확인하는 중…')});
      }
      await new Promise(r => setTimeout(r, Math.max(0, start + 12000 - performance.now())));
      return samples;
    }''')
    assert len(samples) == 48 and all(s['row'] and not s['checking'] for s in samples), samples
    # Observe manual checking via the browser even while the route handler sleeps.
    page.evaluate('''panel => {
      window.manualSeen = false;
      const observer = new MutationObserver(() => {
        if (panel.textContent.includes('적용 효과를 확인하는 중…')) window.manualSeen = true;
      });
      observer.observe(panel, {subtree: true, childList: true, characterData: true});
      window.manualObserver = observer;
    }''', panel.element_handle())
    panel.get_by_role('button', name='새로 고침').click()
    page.wait_for_timeout(700)
    assert page.evaluate('window.manualSeen')
    assert not panel.get_by_text('적용 효과를 확인하는 중…').count()
    page.evaluate('window.manualObserver.disconnect()')
    result = {'width': width, 'view': view, 'samples': samples,
              'request_gaps_seconds': [round(b-a, 3) for a, b in zip(hits, hits[1:], strict=False)], 'manual_seen': True}
    if view == 'shop':
        root.get_by_role('button', name='아메리카노 구매 선택').click()
        dialog = page.get_by_role('dialog', name='구매 확인 · 아메리카노')
        expect(dialog).to_be_visible()
        measurements = dialog.evaluate('''async dialog => {
          const start = performance.now(), samples = [];
          for (let tick = 0; tick < 240; tick++) {
            await new Promise(r => setTimeout(r, Math.max(0, start + tick * 25 - performance.now())));
            const button = [...dialog.querySelectorAll('button')].find(b => b.textContent.includes('구매 및 사용'));
            samples.push({ms: Math.round(performance.now()-start), disabled: button.disabled,
              reason: dialog.textContent.includes('적용 효과를 확인한 뒤 구매할 수 있습니다.')});
          }
          return samples;
        }''')
        result['purchase_samples'] = measurements
        assert len(measurements) == 240
    page.close()
    print(json.dumps(result, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    parser.add_argument('--out', type=Path)
    args = parser.parse_args()
    out = args.out if args.out is not None else Path(tempfile.mkdtemp(prefix='active-effect-quiet-'))
    out.mkdir(parents=True, exist_ok=True)
    print(f'Output directory: {out.resolve()}', flush=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/chromium')
        try:
            for width in (1440, 390):
                for view in ('stats', 'shop'):
                    run(browser, args.url, width, view, out)
        finally:
            browser.close()
