"""Measure real API-mode plaque-green controls with fixed responses."""
import argparse
import importlib.util
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

spec = importlib.util.spec_from_file_location('campus_item_art', Path(__file__).with_name('campus-item-art.py'))
assert spec and spec.loader
art = importlib.util.module_from_spec(spec)
spec.loader.exec_module(art)


def contrast(rgb_a, rgb_b):
    def luminance(rgb):
        channels = [value / 255 for value in rgb]
        linear = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
        return sum(value * weight for value, weight in zip(linear, (0.2126, 0.7152, 0.0722), strict=True))
    high, low = sorted((luminance(rgb_a), luminance(rgb_b)), reverse=True)
    return (high + 0.05) / (low + 0.05)


def measure(button, width, label):
    expect(button).to_be_visible()
    colors = button.evaluate('''element => {
      const style = getComputedStyle(element);
      const rgb = value => value.match(/\\d+/g).map(Number);
      return {background: rgb(style.backgroundColor), color: rgb(style.color), opacity: style.opacity};
    }''')
    ratio = contrast(colors['color'], colors['background'])
    print(f'{width} {label}: {colors}, contrast={ratio:.4f}:1', flush=True)
    assert colors['background'] == [21, 128, 61] and colors['color'] == [255, 255, 255], colors
    assert colors['opacity'] == '1' and ratio >= 4.5, colors


def run(browser, url, width, out):
    desktop = width >= 1024
    page = browser.new_page(viewport={'width': width, 'height': 900 if desktop else 844}, has_touch=not desktop, reduced_motion='reduce')
    try:
        art.serve(page, level=1)
        page.goto(url, wait_until='networkidle')
        stats = art.open_stats(page, desktop)
        altar = art.open_altar(stats, desktop)
        upgrade = altar.get_by_role('button', name='클리커 강화하기')
        expect(upgrade).to_be_enabled()
        measure(upgrade, width, 'upgrade')
        altar.screenshot(path=str(out / f'pi-6b-{width}-upgrade.png'), animations='disabled')
        if not desktop:
            page.keyboard.press('Escape')
            expect(stats).to_be_hidden()
        page.get_by_role('button', name='상점', exact=True).click()
        shop = page.get_by_role('dialog', name='캠퍼스 잡화점')
        shop.get_by_role('button', name='아메리카노 구매 선택').click()
        confirm = page.get_by_role('dialog', name='구매 확인 · 아메리카노')
        buy = confirm.get_by_role('button', name='250점 구매 및 사용')
        expect(buy).to_be_enabled()
        measure(buy, width, 'purchase')
        page.screenshot(path=str(out / f'pi-6b-{width}-shop.png'), animations='disabled')
        page.keyboard.press('Escape')
        page.keyboard.press('Escape')
        page.get_by_role('button', name='테스트 도구', exact=True).click()
        tools = page.get_by_role('navigation', name='서비스 흐름')
        campus = tools.get_by_role('button', name='🎮 메인 게임 화면')
        measure(campus, width, 'selected campus tool')
    finally:
        page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    parser.add_argument('--out', type=Path)
    args = parser.parse_args()
    out = args.out or Path(tempfile.mkdtemp(prefix='plaque-green-'))
    out.mkdir(parents=True, exist_ok=True)
    print(f'Output: {out.resolve()}', flush=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path='/usr/bin/chromium')
        try:
            for width in (1280, 390):
                run(browser, args.url, width, out)
        finally:
            browser.close()
